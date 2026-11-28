import type { MetadataRoute } from "next";

// Makes the admin console installable as its own app, separate from the student site.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "GET Hub Admin",
    short_name: "GET Admin",
    description: "Analytics and user activity for GET Hub.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#0F1012",
    theme_color: "#141413",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Online now", url: "/online", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Users", url: "/users", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Tests", url: "/tests", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
