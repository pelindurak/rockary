/** @type {import('next').NextConfig} */
const nextConfig = {
  // The medal images and jingles are read from disk by the API routes.
  outputFileTracingIncludes: {
    "/api/**/*": ["./assets/**/*"],
  },
  serverExternalPackages: ["sharp"],
};

export default nextConfig;
