import type { NextConfig } from "next";

// GitHub Pages serves plain files from https://omicron6.github.io/sookta-tracker/, so the site is exported as static files.
const nextConfig: NextConfig = {
  output: "export",
  basePath: "/sookta-tracker",
};

export default nextConfig;
