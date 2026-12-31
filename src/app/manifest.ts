import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Regulars",
    short_name: "Regulars",
    description: "The coffees you and your friends drink, ranked and mapped.",
    id: "/",
    start_url: "/",
    display: "standalone",
    lang: "en-GB",
    background_color: "#f4f7fa",
    theme_color: "#f4f7fa",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Log a coffee", url: "/add" }],
  };
}
