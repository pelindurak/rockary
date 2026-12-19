/** @type {import('next').NextConfig} */
const nextConfig = {
  // The medal images and the segmentation model are read from disk by the API routes.
  outputFileTracingIncludes: {
    // ONNX Runtime loads its native library by a computed path that the tracer can't follow, so name the
    // Linux one (what Vercel runs on) here. The macOS and Windows ones are left out: about 220 MB.
    "/api/**/*": ["./assets/**/*", "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*"],
  },
  serverExternalPackages: ["sharp", "onnxruntime-node"],
};

export default nextConfig;
