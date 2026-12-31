"use client";

import { Marker, type Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LatLng } from "@/lib/types";

interface MapMarkerProps {
  map: MapLibreMap;
  at: LatLng;
  /** Drawn above its neighbours. */
  raised?: boolean;
  children: ReactNode;
}

/** Puts React content at a place on the map. MapLibre moves the wrapper; React owns what is inside. */
export function MapMarker({ map, at, raised = false, children }: MapMarkerProps) {
  const [element] = useState(() => document.createElement("div"));
  const marker = useRef<Marker | null>(null);
  const { lat, lng } = at;

  useEffect(() => {
    const added = new Marker({ element }).setLngLat([lng, lat]).addTo(map);
    marker.current = added;
    return () => {
      added.remove();
    };
  }, [map, element, lat, lng]);

  useEffect(() => {
    const wrapper = marker.current?.getElement();
    if (wrapper) wrapper.style.zIndex = raised ? "1" : "";
  }, [raised]);

  return createPortal(children, element);
}
