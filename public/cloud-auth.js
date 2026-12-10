(() => {
  const ownerDocument = document.currentScript.ownerDocument;
  const ownerWindow = ownerDocument.defaultView;
  const params = new ownerWindow.URLSearchParams(ownerWindow.location.search);
  const message = {
    type: "vedav:dropbox-auth",
    state: params.get("state"),
    code: params.get("code"),
    error: params.get("error"),
  };
  ownerWindow.history.replaceState(null, "", ownerWindow.location.pathname);
  if (ownerWindow.opener && message.state) {
    ownerWindow.opener.postMessage(message, ownerWindow.location.origin);
  } else {
    ownerDocument.querySelector("p").textContent =
      "Return to VeDav and connect Dropbox again.";
  }
})();
