/* Real Firefox, isolated temporary profile. No personal tabs or devices are changed. */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");
const { execFileSync } = require("node:child_process");
const { Builder, By, until } = require("selenium-webdriver");
const firefox = require("selenium-webdriver/firefox");
const UUID = "b677793e-6ba2-4414-8cce-37c64df461ea";
const ID = "url-audio-router@xtnk.github.io";
const extension = path.resolve(__dirname, "../extension");
let driver, server, temporary;
async function evaluate(script, ...args) {
  return driver
    .executeAsyncScript(
      `const done = arguments[arguments.length-1]; (async () => { ${script} })().then(value => done({value}), error => done({error: String(error)}));`,
      ...args,
    )
    .then((result) => {
      if (result.error) throw new Error(result.error);
      return result.value;
    });
}
async function extensionPage(page = "options.html") {
  // Firefox 161 blocks direct WebDriver navigation to extension URLs. Use the
  // browser chrome in this isolated automation profile to open its own page.
  await driver.setContext("chrome");
  await driver.executeScript(
    "gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), {triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});",
    `moz-extension://${UUID}/${page}`,
  );
  await driver.setContext("content");
  await driver.wait(until.elementLocated(By.css("#notice")), 10000);
}
async function run() {
  temporary = await fs.mkdtemp(
    path.join(os.tmpdir(), "url-audio-router-smoke-"),
  );
  const copy = path.join(temporary, "extension");
  await fs.cp(extension, copy, { recursive: true });
  const manifest = JSON.parse(
    await fs.readFile(path.join(copy, "manifest.json"), "utf8"),
  );
  // Pregrant only our fixture host in the test package. Production remains optional-per-site.
  manifest.host_permissions = ["https://localhost/*"];
  await fs.writeFile(
    path.join(copy, "manifest.json"),
    JSON.stringify(manifest),
  );
  const openssl =
    process.env.OPENSSL ||
    (process.platform === "win32"
      ? "C:/Program Files/Git/usr/bin/openssl.exe"
      : "openssl");
  execFileSync(
    openssl,
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      path.join(temporary, "key.pem"),
      "-out",
      path.join(temporary, "cert.pem"),
      "-subj",
      "/CN=localhost",
      "-days",
      "1",
    ],
    {
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, MSYS_NO_PATHCONV: "1" },
    },
  );
  server = https.createServer(
    {
      key: await fs.readFile(path.join(temporary, "key.pem")),
      cert: await fs.readFile(path.join(temporary, "cert.pem")),
    },
    (_request, response) => {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(
        '<!doctype html><title>Audio routing fixture</title><h1>Audio routing fixture</h1><video id="first" controls></video>',
      );
    },
  );
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(443, "127.0.0.1", resolve);
  });
  const options = new firefox.Options()
    .addArguments("-headless")
    .setPreference(
      "extensions.webextensions.uuids",
      JSON.stringify({ [ID]: UUID }),
    )
    .setPreference("network.dns.disableIPv6", true)
    .setPreference("security.notification_enable_delay", 0);
  if (process.env.FIREFOX_BINARY) options.setBinary(process.env.FIREFOX_BINARY);
  options.setAcceptInsecureCerts(true);
  driver = await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .setFirefoxService(
      new firefox.ServiceBuilder().addArguments("--allow-system-access"),
    )
    .build();
  await driver.installAddon(copy, true);
  await extensionPage();
  const initial = await evaluate(
    'return await browser.runtime.sendMessage({type:"get-config"});',
  );
  assert.equal(initial.schema, 1);
  const c = {
    ...initial,
    outputs: [{ id: "speaker", name: "Test speaker" }],
    rules: [
      {
        id: "test",
        name: "Local route",
        pattern: "https://localhost/*",
        outputId: "default",
        enabled: true,
      },
    ],
  };
  await evaluate(
    'return await browser.runtime.sendMessage({type:"save-config",config:arguments[0]});',
    c,
  );
  assert.equal(
    (
      await evaluate(
        "return await browser.scripting.getRegisteredContentScripts();",
      )
    )[0].matches[0],
    "https://localhost/*",
  );
  await driver.get("https://localhost/");
  const siteHandle = await driver.getWindowHandle();
  await driver.switchTo().newWindow("tab");
  await extensionPage();
  const controlHandle = await driver.getWindowHandle();
  async function status(url = "https://localhost/*") {
    return evaluate(
      'const tabs=await browser.tabs.query({url:arguments[0]}); return await browser.tabs.sendMessage(tabs[0].id,{type:"status"},{frameId:0});',
      url,
    );
  }
  let result = await status();
  assert.equal(result.kind, "routed");
  assert.equal(result.count, 1);
  console.log(
    "PASS: real Firefox content script, rule resolution, media routing, and status messaging",
  );
  await driver.switchTo().window(siteHandle);
  await driver.executeScript(
    'document.body.append(document.createElement("audio")); history.pushState({}, "", "/new-page");',
  );
  await driver.switchTo().window(controlHandle);
  await driver.wait(async () => (await status()).count === 2, 10000);
  console.log("PASS: dynamically created media and single-page navigation");
  c.rules[0].outputId = "speaker";
  await evaluate(
    'return await browser.runtime.sendMessage({type:"save-config",config:arguments[0]});',
    c,
  );
  result = await status();
  assert.equal(result.kind, "authorization");
  const selectDevice = await driver.wait(
    until.elementLocated(
      By.xpath('//button[normalize-space()="Select real device"]'),
    ),
    10000,
  );
  await selectDevice.click();
  await driver.switchTo().window(siteHandle);
  await driver.wait(
    () =>
      driver.executeScript(
        'return [...document.querySelectorAll("div")].some(e=>e.style.zIndex==="2147483647")',
      ),
    10000,
  );
  console.log(
    "PASS: options-page Select real device opens the picker on the matching website",
  );
  if (process.env.UAR_TEST_AUDIO_OUTPUT === "1") {
    const host = await driver.findElement(By.css('div[style*="2147483647"]'));
    const shadow = await host.getShadowRoot();
    await (await shadow.findElement(By.css("button:not(.close)"))).click();
    await driver.setContext("chrome");
    await driver.wait(
      () =>
        driver.executeScript(
          'return !!PopupNotifications.getNotification("webRTC-shareDevices",gBrowser.selectedBrowser);',
        ),
      10000,
    );
    await driver.executeScript(
      'const list=document.getElementById("webRTC-selectSpeaker-richlistbox"); if (!list?.children.length) throw new Error("No physical output devices are available for this optional test."); list.selectedIndex=list.children.length>1?1:0; document.getElementById("webRTC-shareDevices-notification").button.click();',
    );
    await driver.setContext("content");
    await driver.switchTo().window(controlHandle);
    await driver.wait(async () => (await status()).kind === "routed", 10000);
    const assigned = await evaluate(
      'const config=await browser.runtime.sendMessage({type:"get-config"}); return config.grants["https://localhost"].speaker.deviceId;',
    );
    await driver.switchTo().newWindow("tab");
    const freshHandle = await driver.getWindowHandle();
    await driver.get("https://localhost/fresh-tab");
    await driver.switchTo().window(controlHandle);
    assert.equal(
      (await status("https://localhost/fresh-tab")).kind,
      "activation",
    );
    await driver.switchTo().window(freshHandle);
    await (await driver.findElement(By.css("h1"))).click();
    await driver.wait(
      async () =>
        (await driver.executeScript(
          'return document.getElementById("first").sinkId;',
        )) === assigned,
      10000,
    );
    await driver.switchTo().window(controlHandle);
    await driver.wait(
      async () =>
        (await status("https://localhost/fresh-tab")).kind === "routed",
      10000,
    );
    await driver.switchTo().window(freshHandle);
    assert.equal(
      await driver.executeScript(
        'return document.getElementById("first").sinkId;',
      ),
      assigned,
    );
    await driver.close();
    console.log(
      "PASS: real output permission is restored in a fresh same-origin tab on a normal page click, without repeating the device picker",
    );
  }
  await driver.switchTo().window(controlHandle);
  c.enabled = false;
  await evaluate(
    'return await browser.runtime.sendMessage({type:"save-config",config:arguments[0]});',
    c,
  );
  result = await status();
  assert.equal(result.kind, "idle");
  assert.equal(
    (
      await evaluate(
        "return await browser.scripting.getRegisteredContentScripts();",
      )
    ).length,
    0,
  );
  console.log(
    "PASS: pause restores control and unregisters automatic injection",
  );
  await driver.manage().window().setRect({ width: 1200, height: 1100 });
  await fs.mkdir(path.resolve(__dirname, "../test-results"), {
    recursive: true,
  });
  await fs.writeFile(
    path.resolve(__dirname, "../test-results/firefox-options.png"),
    await driver.takeScreenshot(),
    "base64",
  );
}
run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (driver) await driver.quit();
    if (server) await new Promise((resolve) => server.close(resolve));
    // Only remove the exact directory created by mkdtemp above.
    if (
      temporary &&
      path.dirname(temporary) === os.tmpdir() &&
      path.basename(temporary).startsWith("url-audio-router-smoke-")
    )
      await fs.rm(temporary, { recursive: true, force: true });
  });
