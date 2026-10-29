const { createProxyMiddleware } = require("http-proxy-middleware");

module.exports = function configureProxy(app) {
  const target =
    process.env.REACT_APP_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.VITE_API_URL ||
    process.env.REACT_APP_DEV_API_TARGET ||
    "http://localhost:8080";

  app.use(
    "/api",
    createProxyMiddleware({
      target: target.replace(/\/api\/?$/, ""),
      changeOrigin: true,
    })
  );
};
