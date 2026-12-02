const params = new URLSearchParams(location.search);
if (params.get("account") === "1" || params.get("view") === "assets") {
  void import("./startup.js");
} else {
  location.replace("/account.html");
}
