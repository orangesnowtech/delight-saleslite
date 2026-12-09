// Sales Engine Lite chat bubble: <script src=".../widget.js" data-business="ID" async></script>
(function () {
  var script = document.currentScript;
  var business = script && script.dataset.business;
  if (!business || document.getElementById("sel-chat")) return;
  var src = new URL(script.src).origin + "/chat/" + encodeURIComponent(business);

  var frame = document.createElement("iframe");
  frame.id = "sel-chat";
  frame.title = "Chat with us";
  frame.allow = "microphone";
  frame.style.cssText =
    "display:none;position:fixed;right:20px;bottom:88px;width:min(380px,calc(100vw - 40px));" +
    "height:min(600px,calc(100vh - 108px));border:0;border-radius:16px;" +
    "box-shadow:0 8px 40px rgba(0,0,0,.25);z-index:2147483647;background:#fff";

  var button = document.createElement("button");
  button.type = "button";
  button.style.cssText =
    "position:fixed;right:20px;bottom:20px;height:56px;padding:0 24px;border:0;border-radius:28px;" +
    "background:#e60000;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer;" +
    "box-shadow:0 4px 16px rgba(0,0,0,.25);z-index:2147483647";

  function show(open) {
    // Load the chat only once someone opens it.
    if (open && !frame.src) frame.src = src;
    frame.style.display = open ? "block" : "none";
    button.textContent = open ? "Close" : "Chat";
    button.setAttribute("aria-expanded", String(open));
  }
  button.addEventListener("click", function () {
    show(frame.style.display === "none");
  });

  show(false);
  document.body.append(frame, button);
})();
