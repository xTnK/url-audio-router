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
const autoMode = process.env.UAR_TEST_CLICK_FREE === "1";
let driver, server, temporary, debugControl;
async function acceptNativeSpeaker() {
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
  const selected = await driver.executeScript(
    'const list=document.getElementById("webRTC-selectSpeaker-richlistbox"); if (!list?.children.length) throw new Error("No physical output devices are available for this optional test."); const sonos=[...list.children].findIndex(item=>/sonos/i.test(item.textContent||item.label||"")); list.selectedIndex=sonos>=0?sonos:list.children.length>1?1:0; document.getElementById("webRTC-shareDevices-notification").button.click(); return {usedSonos:sonos>=0};',
  );
  console.log("PHYSICAL OUTPUT:", JSON.stringify(selected));
  await driver.setContext("content");
}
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
  if (process.env.UAR_TEST_YOUTUBE === "1")
    manifest.host_permissions.push("https://*.youtube.com/*");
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
  const silence = Buffer.alloc(16044);
  silence.write("RIFF", 0);
  silence.writeUInt32LE(silence.length - 8, 4);
  silence.write("WAVEfmt ", 8);
  silence.writeUInt32LE(16, 16);
  silence.writeUInt16LE(1, 20);
  silence.writeUInt16LE(1, 22);
  silence.writeUInt32LE(8000, 24);
  silence.writeUInt32LE(16000, 28);
  silence.writeUInt16LE(2, 32);
  silence.writeUInt16LE(16, 34);
  silence.write("data", 36);
  silence.writeUInt32LE(16000, 40);
  server = https.createServer(
    {
      key: await fs.readFile(path.join(temporary, "key.pem")),
      cert: await fs.readFile(path.join(temporary, "cert.pem")),
    },
    (request, response) => {
      if (request.url.startsWith("/silence.wav")) {
        response.writeHead(200, { "Content-Type": "audio/wav" });
        response.end(silence);
        return;
      }
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(
        '<!doctype html><title>Audio routing fixture</title><h1>Audio routing fixture</h1><video id="first" muted controls preload="auto" src="/silence.wav"></video><script>setInterval(()=>{const tile=document.createElement("span"); tile.textContent="Page update"; document.body.append(tile);tile.remove()},20)</script>',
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
  if (
    autoMode ||
    (process.env.UAR_PROBE_AUTO === "1" &&
      process.env.UAR_PROBE_SYNTHETIC !== "1")
  ) {
    options.setPreference("media.navigator.streams.fake", true);
    options.setPreference("media.navigator.permission.fake", true);
  }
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
  debugControl = controlHandle;
  async function status(url = "https://localhost/*") {
    return evaluate(
      'const value=arguments[0], requested=new URL(value); const tabs=await browser.tabs.query({url:value.includes("*")?value:requested.origin+"/*"}); const tab=tabs.find(tab=>{if(value.includes("*"))return true;const actual=new URL(tab.url);return actual.pathname===requested.pathname&&(!requested.searchParams.has("v")||actual.searchParams.get("v")===requested.searchParams.get("v"));}); if(!tab)throw new Error("The expected test page is not open after navigation."); return await browser.tabs.sendMessage(tab.id,{type:"status"},{frameId:0});',
      url,
    );
  }
  let result = await status();
  await driver.wait(async () => (await status()).kind === "routed", 10000);
  result = await status();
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
  await driver.wait(
    async () => (await status()).kind === "authorization",
    10000,
  );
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
    await acceptNativeSpeaker();
    await driver.switchTo().window(controlHandle);
    await driver.wait(async () => (await status()).kind === "routed", 10000);
    const assigned = await evaluate(
      'const config=await browser.runtime.sendMessage({type:"get-config"}); return config.grants["https://localhost"].speaker.deviceId;',
    );
    if (process.env.UAR_PROBE_AUTO === "1") {
      for (const mode of process.env.UAR_PROBE_SYNTHETIC === "1"
        ? ["saved-speaker", "synthetic-constraint"]
        : [
            "saved-speaker",
            "microphone-permission",
            "brief-simulated-capture",
          ]) {
        await driver.switchTo().newWindow("tab");
        const handle = await driver.getWindowHandle();
        await driver.get(`https://localhost/probe-${mode}`);
        if (mode !== "saved-speaker" && mode !== "synthetic-constraint") {
          await driver.setContext("chrome");
          await driver.executeScript(
            'Services.perms.addFromPrincipal(gBrowser.selectedBrowser.contentPrincipal,"microphone",Ci.nsIPermissionManager.ALLOW_ACTION);',
          );
          await driver.setContext("content");
        }
        const probe = await evaluate(
          `
          const before = navigator.userActivation.isActive;
          let ended = true;
          if (arguments[0] === "brief-simulated-capture" || arguments[0] === "synthetic-constraint") {
            const stream = await navigator.mediaDevices.getUserMedia({audio:true,video:false,...(arguments[0] === "synthetic-constraint" ? {fake:true} : {})});
            const tracks=stream.getTracks(); tracks.forEach(track=>track.stop()); ended=tracks.every(track=>track.readyState==="ended");
          }
          const devices=await navigator.mediaDevices.enumerateDevices();
          let switched=false, error=null;
          try { await document.getElementById("first").setSinkId(arguments[1]); switched=true; } catch(e) { error=e.name; }
          return {mode:arguments[0],activationBefore:before,activationAfter:navigator.userActivation.isActive,microphonePermission:(await navigator.permissions.query({name:"microphone"})).state,outputCount:devices.filter(device=>device.kind==="audiooutput").length,savedOutputVisible:devices.some(device=>device.deviceId===arguments[1]),allTracksStopped:ended,switched,error};
        `,
          mode,
          assigned,
        );
        console.log("NO-CLICK PROBE:", JSON.stringify(probe));
        await driver.close();
        await driver.switchTo().window(controlHandle);
      }
    }
    if (autoMode) {
      await driver.switchTo().window(siteHandle);
      await driver.setContext("chrome");
      await driver.executeScript(
        'Services.perms.addFromPrincipal(gBrowser.selectedBrowser.contentPrincipal,"microphone",Ci.nsIPermissionManager.ALLOW_ACTION);',
      );
      await driver.setContext("content");
      await driver.switchTo().window(controlHandle);
      const automatic = await evaluate(
        'return await browser.runtime.sendMessage({type:"get-config"});',
      );
      automatic.rules[0].micUnlock = true;
      await evaluate(
        'return await browser.runtime.sendMessage({type:"save-config",config:arguments[0]});',
        automatic,
      );
    }
    const freshTabs = [];
    for (
      let index = 0;
      index < Number(process.env.UAR_STRESS_TABS || 1);
      index++
    ) {
      await driver.switchTo().newWindow("tab");
      const freshHandle = await driver.getWindowHandle();
      freshTabs.push(freshHandle);
      const freshUrl = `https://localhost/fresh-tab-${index}`;
      await driver.get(freshUrl);
      if (!autoMode) {
        await driver.switchTo().window(controlHandle);
        await driver.wait(
          async () => (await status(freshUrl)).kind === "activation",
          10000,
        );
        await driver.switchTo().window(freshHandle);
        await (await driver.findElement(By.css("h1"))).click();
      }
      await driver.wait(
        async () =>
          (await driver.executeScript(
            'return document.getElementById("first").sinkId;',
          )) === assigned,
        10000,
      );
      await driver.executeAsyncScript(
        'const done=arguments[arguments.length-1],video=document.getElementById("first");video.addEventListener("loadedmetadata",()=>video.play().then(()=>done(true),()=>done(false)),{once:true});video.src="/silence.wav?next="+Date.now();',
      );
      await driver.wait(
        async () =>
          (await driver.executeScript(
            'return document.getElementById("first").sinkId;',
          )) === assigned,
        10000,
      );
      await driver.switchTo().window(controlHandle);
      await driver.wait(
        async () => (await status(freshUrl)).kind === "routed",
        10000,
      );
      await driver.switchTo().window(freshHandle);
      assert.equal(
        await driver.executeScript(
          'return document.getElementById("first").sinkId;',
        ),
        assigned,
      );
      const start = Date.now();
      await driver.switchTo().window(controlHandle);
      const report = await status(freshUrl);
      assert.ok(
        Date.now() - start < 1500,
        "Status must not wait for audio routing",
      );
      assert.equal(report.diagnostics.stalled, 0);
      if (autoMode) {
        assert.equal(report.diagnostics.inputAccess, "ready");
        await driver.switchTo().window(freshHandle);
        assert.equal(
          await driver.executeScript(
            "return navigator.userActivation.hasBeenActive;",
          ),
          false,
        );
        await driver.switchTo().window(controlHandle);
      }
      console.log(
        `PASS: stress tab ${index + 1}, decoded media, source replacement, DOM churn, saved output, responsive status${autoMode ? ", no page activation" : ""}`,
      );
    }
    for (const handle of freshTabs) {
      await driver.switchTo().window(handle);
      await driver.close();
    }
    console.log(
      autoMode
        ? "PASS: saved output restored in new documents without page activation, using opted-in temporary input"
        : "PASS: real output permission is restored in a fresh same-origin tab on a normal page click, without repeating the device picker",
    );
  }
  if (process.env.UAR_TEST_YOUTUBE === "1") {
    await driver.switchTo().window(controlHandle);
    const youtubeConfig = await evaluate(
      'return await browser.runtime.sendMessage({type:"get-config"});',
    );
    youtubeConfig.rules.push({
      id: "youtube",
      name: "YouTube on speakers",
      pattern: "https://*.youtube.com/*",
      outputId: "speaker",
      enabled: true,
      micUnlock: autoMode,
    });
    await evaluate(
      'return await browser.runtime.sendMessage({type:"save-config",config:arguments[0]});',
      youtubeConfig,
    );
    await driver.switchTo().newWindow("tab");
    const youtubeHandle = await driver.getWindowHandle();
    await driver.get("https://www.youtube.com/watch?v=aqz-KE-bpKQ");
    const buttons = await driver.executeScript(
      'return [...document.querySelectorAll("button")].filter(e=>e.offsetWidth).map(e=>e.innerText.trim()).filter(Boolean);',
    );
    for (const label of ["Reject all", "Tout refuser"])
      if (buttons.includes(label)) {
        await (
          await driver.findElement(
            By.xpath(`//button[normalize-space()="${label}"]`),
          )
        ).click();
        break;
      }
    await driver.wait(until.elementLocated(By.css("video")), 20000);
    await driver.executeScript(
      'document.querySelectorAll("video").forEach(v=>{v.muted=true;v.pause()});',
    );
    console.log(
      "YOUTUBE PAGE:",
      JSON.stringify(
        await driver.executeScript(
          'return {url:location.href,title:document.title,videoCount:document.querySelectorAll("video").length};',
        ),
      ),
    );
    await driver.switchTo().window(controlHandle);
    await driver.wait(
      async () =>
        (await status("https://www.youtube.com/*")).kind === "authorization",
      10000,
    );
    await evaluate(
      'const tabs=await browser.tabs.query({url:"https://www.youtube.com/*"}); await browser.runtime.sendMessage({type:"prepare-tab",tabId:tabs[0].id}); return await browser.tabs.sendMessage(tabs[0].id,{type:"choose-output"},{frameId:0});',
    );
    await driver.switchTo().window(youtubeHandle);
    await acceptNativeSpeaker();
    if (autoMode) {
      await driver.setContext("chrome");
      await driver.executeScript(
        'Services.perms.addFromPrincipal(gBrowser.selectedBrowser.contentPrincipal,"microphone",Ci.nsIPermissionManager.ALLOW_ACTION);',
      );
      await driver.setContext("content");
    }
    await driver.switchTo().window(controlHandle);
    await driver.wait(
      async () => (await status("https://www.youtube.com/*")).kind === "routed",
      15000,
    );
    console.log("PASS: live YouTube page uses an authorized physical output");
    await driver.switchTo().window(youtubeHandle);
    const links = await driver.executeScript(
      'return [...new Set([...document.links].filter(a=>a.offsetWidth && a.pathname==="/watch").map(a=>a.href))].slice(0,5);',
    );
    assert.ok(
      links.length > 0,
      "Live YouTube must expose another video link to test",
    );
    await driver.close();
    for (const [index, url] of links.entries()) {
      await driver.switchTo().window(controlHandle);
      await driver.switchTo().newWindow("tab");
      const handle = await driver.getWindowHandle();
      await driver.get(url);
      await driver.wait(until.elementLocated(By.css("video")), 20000);
      await driver.executeScript(
        'document.querySelectorAll("video").forEach(v=>{v.muted=true;v.pause()});',
      );
      if (!autoMode) await (await driver.findElement(By.css("body"))).click();
      await driver.wait(
        async () =>
          driver.executeScript(
            'return [...document.querySelectorAll("video")].some(v=>!!v.sinkId);',
          ),
        15000,
      );
      await driver.switchTo().window(controlHandle);
      await driver.wait(
        async () => (await status(url)).kind === "routed",
        10000,
      );
      if (autoMode) {
        await driver.switchTo().window(handle);
        assert.equal(
          await driver.executeScript(
            "return navigator.userActivation.hasBeenActive;",
          ),
          false,
        );
        await driver.switchTo().window(controlHandle);
      }
      console.log(
        `PASS: live YouTube new video tab ${index + 1}, saved output restored${autoMode ? ", no page activation" : ""}`,
      );
      await driver.switchTo().window(handle);
      await driver.close();
    }
  }
  await driver.switchTo().window(controlHandle);
  c.enabled = false;
  await evaluate(
    'return await browser.runtime.sendMessage({type:"save-config",config:arguments[0]});',
    c,
  );
  await driver.wait(async () => (await status()).kind === "idle", 10000);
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
  .catch(async (error) => {
    if (driver) {
      try {
        await driver.setContext("content");
        const details = await evaluate(
          'return {url:location.href,title:document.title,activated:navigator.userActivation?.hasBeenActive,permission:await navigator.permissions.query({name:"microphone"}).then(p=>p.state),media:[...document.querySelectorAll("video")].map(v=>({ready:v.readyState,hasSink:!!v.sinkId,paused:v.paused,error:v.error?.message})),playerError:document.querySelector(".ytp-error-content-wrap")?.innerText};',
        );
        console.error("FAILED PAGE:", JSON.stringify(details));
        if (debugControl) {
          await driver.switchTo().window(debugControl);
          console.error(
            "FAILED ROUTING:",
            JSON.stringify(
              await evaluate(
                'const tabs=await browser.tabs.query({url:arguments[0]}); return tabs[0] ? await browser.tabs.sendMessage(tabs[0].id,{type:"status"},{frameId:0}) : null;',
                details.url,
              ),
            ),
          );
        }
      } catch (diagnosticError) {
        console.error("Diagnostic unavailable:", diagnosticError.message);
      }
    }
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
