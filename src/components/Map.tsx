import { useLanguage } from "../i18n";
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { loadData, type LoadedData } from "../utils/dataLoader";
import { haversineMeters, makeCirclePolygon, pointInPolygon } from "../utils/geo";
import type { FilterState } from "./Filters";
import type { SearchResult } from "../utils/search";
import type { PopupData } from "./Popup";
import type { CruiseStop } from "../utils/cruise";

const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [{ id: "osm-tiles", type: "raster", source: "osm" }],
};

export type MapViewHandle = {
  flyToSearchResult: (result: SearchResult) => void;
  locate: () => void;
  cancelPinMode: () => void;
  showWalkingRadius: (center: [number, number], minutes: 5 | 10) => void;
  clearOverlays: () => void;
  enterPinMode: () => void;
  removePin: () => void;
  showCruiseRoute: (
    routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null,
    stops: CruiseStop[],
  ) => void;
  clearCruiseRoute: () => void;
};

type Props = {
  filters: FilterState;
  vehiclePosition?: [number, number] | null;
  destination?: SearchResult | null;
  onReady?: () => void;
  onUnavailable?: () => void;
  onSelectSegment: (data: PopupData | null) => void;
  onLocationChange: (pos: [number, number] | null) => void;
  onPinChange: (pos: [number, number] | null) => void;
};

export const MapView = forwardRef<MapViewHandle, Props>(
  ({ filters, onSelectSegment, onLocationChange, onPinChange, vehiclePosition, destination, onReady, onUnavailable }, ref) => {
    const { t } = useLanguage();
    const [mapError, setMapError] = useState("");
    const readyCbRef = useRef(onReady); readyCbRef.current = onReady;
    const filtersRef = useRef(filters); filtersRef.current = filters;
    const unavailableRef = useRef(onUnavailable); unavailableRef.current = onUnavailable;
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const dataRef = useRef<LoadedData | null>(null);
    const userMarkerRef = useRef<maplibregl.Marker | null>(null);
    const pinMarkerRef = useRef<maplibregl.Marker | null>(null);
    const pinModeRef = useRef(false);
    const pinClickHandlerRef = useRef<((e: maplibregl.MapMouseEvent) => void) | null>(null);
    const readyRef = useRef(false);
    const selectCbRef = useRef(onSelectSegment);
    selectCbRef.current = onSelectSegment;
    const pinCbRef = useRef(onPinChange);
    pinCbRef.current = onPinChange;
    const cruiseMarkersRef = useRef<maplibregl.Marker[]>([]);

    const activeRadiusRef = useRef<{ center: [number, number]; minutes: 5 | 10 } | null>(null);

    const handleFeatureClick = useCallback(
      (_map: maplibregl.Map, e: maplibregl.MapMouseEvent & { features?: any[] }) => {
        if (pinModeRef.current) return;
        const f = e.features?.[0];
        if (!f || !dataRef.current) return;
        const props = f.properties as any;
        const center = (f.geometry as any).coordinates as [number, number];

        let nearestMeter: number | null = null;
        const mts = dataRef.current.meters;
        if (mts.length > 0) {
          let best = Infinity;
          for (const m of mts) {
            const d = haversineMeters(center, m.geometry.coordinates as [number, number]);
            if (d < best) best = d;
          }
          nearestMeter = Math.round(best);
        }

        selectCbRef.current({
          streetDisplay: props.streetDisplay || props.street || "",
          zone: props.zone || "other",
          spaces: Number(props.totalSpaces) || Number(props.spaces) || 0,
          distrito: props.distrito || "",
          barrio: props.barrio || "",
          nearestMeter,
        });
      },
      [],
    );

    const placePin = useCallback((map: maplibregl.Map, lngLat: [number, number], notify = true) => {
      if (pinMarkerRef.current) {
        pinMarkerRef.current.setLngLat(lngLat);
      } else {
        const el = document.createElement("div");
        el.style.cssText =
          "width:28px;height:28px;background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23ef4444'%3E%3Cpath d='M12 0C7.31 0 3.5 3.81 3.5 8.5c0 6.38 8.5 15.5 8.5 15.5s8.5-9.12 8.5-15.5C20.5 3.81 16.69 0 12 0zm0 12a3.5 3.5 0 110-7 3.5 3.5 0 010 7z'/%3E%3C/svg%3E\") center/contain no-repeat;cursor:grab;";
        pinMarkerRef.current = new maplibregl.Marker({ element: el, draggable: true })
          .setLngLat(lngLat)
          .addTo(map);

        pinMarkerRef.current.on("dragend", () => {
          const pos = pinMarkerRef.current!.getLngLat();
          const c: [number, number] = [pos.lng, pos.lat];
          pinCbRef.current(c);
          if (activeRadiusRef.current && dataRef.current) {
            activeRadiusRef.current.center = c;
            drawWalkingRadius(mapRef.current!, c, activeRadiusRef.current.minutes, dataRef.current.serPoints.filter((f) => filtersRef.current[f.properties.zone]));
          }
        });
      }
      if (notify) pinCbRef.current(lngLat);
    }, []);

    useEffect(() => {
      if (!containerRef.current || mapRef.current) return;

      let disposed = false;
      let map: maplibregl.Map;
      try { map = new maplibregl.Map({
        container: containerRef.current,
        style: OSM_STYLE,
        center: [-3.7038, 40.4168],
        zoom: 14,
        maxZoom: 19,
        attributionControl: { compact: true },
      }); } catch { setMapError(t("El mapa 3D no está disponible en este navegador. La búsqueda y la lista siguen funcionando; también puedes introducir coordenadas.")); unavailableRef.current?.(); return; }

      map.addControl(new maplibregl.NavigationControl(), "top-right");

      map.on("load", () => {
        loadData().then((data) => {
          if (disposed) return;
          dataRef.current = data;

          map.addSource("ser", { type: "geojson", data: data.serGeoJson });
          map.addSource("meters", { type: "geojson", data: data.metersGeoJson });

          map.addLayer({
            id: "ser-points",
            type: "circle",
            source: "ser",
            paint: {
              "circle-radius": [
                "interpolate", ["linear"], ["zoom"],
                12, 2, 15, 5, 18, 8,
              ],
              "circle-color": [
                "match", ["get", "zone"],
                "blue", "#3b82f6", "green", "#16a34a", "#f97316",
              ],
              "circle-opacity": 0.85,
              "circle-stroke-width": 0.5,
              "circle-stroke-color": "#ffffff",
            },
          });

          map.addLayer({
            id: "meter-layer",
            type: "circle",
            source: "meters",
            paint: {
              "circle-radius": [
                "interpolate", ["linear"], ["zoom"],
                12, 1.5, 15, 3, 18, 5,
              ],
              "circle-color": "#facc15",
              "circle-stroke-width": 1,
              "circle-stroke-color": "#854d0e",
            },
          });

          map.addLayer({
            id: "ser-highlight-glow",
            type: "circle",
            source: "ser",
            filter: ["==", ["get", "street"], "__none__"],
            paint: {
              "circle-radius": [
                "interpolate", ["linear"], ["zoom"],
                12, 7, 15, 12, 18, 16,
              ],
              "circle-color": "#ffffff",
              "circle-opacity": 0.5,
              "circle-blur": 0.6,
            },
          });

          map.addLayer({
            id: "ser-highlight-ring",
            type: "circle",
            source: "ser",
            filter: ["==", ["get", "street"], "__none__"],
            paint: {
              "circle-radius": [
                "interpolate", ["linear"], ["zoom"],
                12, 5, 15, 9, 18, 14,
              ],
              "circle-color": [
                "match", ["get", "zone"],
                "blue", "#3b82f6", "green", "#16a34a", "#f97316",
              ],
              "circle-opacity": 0.95,
              "circle-stroke-width": 2.5,
              "circle-stroke-color": "#ffffff",
            },
          });

          map.on("click", "ser-points", (e) => handleFeatureClick(map, e));
          map.on("mouseenter", "ser-points", () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", "ser-points", () => {
            if (!pinModeRef.current) map.getCanvas().style.cursor = "";
          });

          readyRef.current = true;
          readyCbRef.current?.();
          applyFilters(map, filtersRef.current);
        }).catch(() => { if (!disposed) { setMapError(t("No se pudieron cargar los datos del mapa. Reintenta o utiliza la búsqueda y la lista.")); unavailableRef.current?.(); } });
      });

      mapRef.current = map;
      return () => { disposed = true; readyRef.current = false; map.remove(); mapRef.current = null; dataRef.current = null; pinMarkerRef.current = null; userMarkerRef.current = null; cruiseMarkersRef.current = []; pinClickHandlerRef.current = null; };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      if (mapRef.current && readyRef.current) {
        applyFilters(mapRef.current, filters);
        if (activeRadiusRef.current && dataRef.current) drawWalkingRadius(mapRef.current, activeRadiusRef.current.center, activeRadiusRef.current.minutes, dataRef.current.serPoints.filter((f) => filters[f.properties.zone]));
      }
    }, [filters]);

    useEffect(() => {
      const map = mapRef.current; if (!map || !vehiclePosition) { userMarkerRef.current?.remove(); userMarkerRef.current = null; return; }
      if (!userMarkerRef.current) userMarkerRef.current = new maplibregl.Marker({ color: "#3b82f6" }).setLngLat(vehiclePosition).addTo(map);
      else userMarkerRef.current.setLngLat(vehiclePosition);
    }, [vehiclePosition]);
    useEffect(() => {
      if (destination && mapRef.current) placePin(mapRef.current, destination.center, false);
    }, [destination, placePin]);

    useImperativeHandle(ref, () => ({
      cancelPinMode: () => {
        const map = mapRef.current; if (!map) return;
        if (pinClickHandlerRef.current) map.off("click", pinClickHandlerRef.current);
        pinClickHandlerRef.current = null; pinModeRef.current = false; map.getCanvas().style.cursor = "";
      },
      flyToSearchResult: (result: SearchResult) => {
        const map = mapRef.current;
        if (!map) return;
        if (pinClickHandlerRef.current) map.off("click", pinClickHandlerRef.current);
        pinClickHandlerRef.current = null; pinModeRef.current = false; map.getCanvas().style.cursor = "";
        placePin(map, result.center, false);
        selectCbRef.current(null);
        if (!readyRef.current) { map.flyTo({ center: result.center, zoom: 16 }); return; }
        clearWalkLayers(map);
        activeRadiusRef.current = null;

        if (result.bbox) {
          map.fitBounds(result.bbox, { padding: 60, maxZoom: 17 });
        } else {
          map.flyTo({ center: result.center, zoom: 16 });
        }

        if (result.type === "street" && result.streetRaw) {
          setHighlight(map, result.streetRaw);
        } else {
          clearHighlight(map);
        }
      },

      locate: () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const center: [number, number] = [pos.coords.longitude, pos.coords.latitude];
            onLocationChange(center);
            const map = mapRef.current;
            if (!map) return;

            if (userMarkerRef.current) userMarkerRef.current.remove();
            const el = document.createElement("div");
            el.style.cssText =
              "width:16px;height:16px;border-radius:50%;background:#3b82f6;border:3px solid #fff;box-shadow:0 0 8px rgba(59,130,246,.6);";
            userMarkerRef.current = new maplibregl.Marker({ element: el })
              .setLngLat(center)
              .addTo(map);
            map.flyTo({ center, zoom: 16 });
          },
          () => {},
          { enableHighAccuracy: true },
        );
      },

      showWalkingRadius: (center: [number, number], minutes: 5 | 10) => {
        const map = mapRef.current;
        if (!map || !dataRef.current) return;
        activeRadiusRef.current = { center, minutes };
        drawWalkingRadius(map, center, minutes, dataRef.current.serPoints.filter((f) => filtersRef.current[f.properties.zone]));
      },

      clearOverlays: () => {
        const map = mapRef.current;
        if (!map) return;
        clearWalkLayers(map);
        clearHighlight(map);
        removeCruiseLayers(map, cruiseMarkersRef.current);
        cruiseMarkersRef.current = [];
        activeRadiusRef.current = null;
      },

      enterPinMode: () => {
        const map = mapRef.current;
        if (!map) return;
        pinModeRef.current = true;
        map.getCanvas().style.cursor = "crosshair";

        if (pinClickHandlerRef.current) {
          map.off("click", pinClickHandlerRef.current);
        }

        const handler = (e: maplibregl.MapMouseEvent) => {
          pinModeRef.current = false;
          map.getCanvas().style.cursor = "";
          map.off("click", handler);
          pinClickHandlerRef.current = null;

          const c: [number, number] = [e.lngLat.lng, e.lngLat.lat];
          placePin(map, c);

          if (activeRadiusRef.current && dataRef.current) {
            activeRadiusRef.current.center = c;
            drawWalkingRadius(map, c, activeRadiusRef.current.minutes, dataRef.current.serPoints.filter((f) => filtersRef.current[f.properties.zone]));
          }
        };

        pinClickHandlerRef.current = handler;
        map.on("click", handler);
      },

      removePin: () => {
        if (pinMarkerRef.current) {
          pinMarkerRef.current.remove();
          pinMarkerRef.current = null;
        }
        pinCbRef.current(null);
      },

      showCruiseRoute: (
        routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null,
        stops: CruiseStop[],
      ) => {
        const map = mapRef.current;
        if (!map || !readyRef.current) return;

        removeCruiseLayers(map, cruiseMarkersRef.current);
        cruiseMarkersRef.current = [];

        if (routeGeoJson) {
          map.addSource("cruise-route", { type: "geojson", data: routeGeoJson });

          map.addLayer({
            id: "cruise-route-casing",
            type: "line",
            source: "cruise-route",
            paint: {
              "line-color": "#1e293b",
              "line-width": 7,
              "line-opacity": 0.5,
            },
            layout: { "line-cap": "round", "line-join": "round" },
          });

          map.addLayer({
            id: "cruise-route-line",
            type: "line",
            source: "cruise-route",
            paint: {
              "line-color": "#f59e0b",
              "line-width": 4,
              "line-dasharray": [2, 1],
            },
            layout: { "line-cap": "round", "line-join": "round" },
          });
        }

        stops.forEach((stop, i) => {
          const el = document.createElement("div");
          el.style.cssText =
            "width:24px;height:24px;background:#f59e0b;border:2px solid #fff;" +
            "border-radius:50%;display:flex;align-items:center;justify-content:center;" +
            "font-size:11px;font-weight:bold;color:#000;box-shadow:0 1px 4px rgba(0,0,0,0.4);";
          el.textContent = String(i + 1);

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat(stop.centroid)
            .addTo(map);
          cruiseMarkersRef.current.push(marker);
        });
      },

      clearCruiseRoute: () => {
        const map = mapRef.current;
        if (!map) return;
        removeCruiseLayers(map, cruiseMarkersRef.current);
        cruiseMarkersRef.current = [];
      },
    }));

    return <div className="relative h-full w-full"><div ref={containerRef} className="h-full w-full" />{mapError && <div role="status" className="absolute inset-0 flex items-center bg-slate-900 p-3"><p className="text-xs leading-relaxed text-amber-200">{t(mapError)}</p></div>}</div>;
  },
);

MapView.displayName = "MapView";

/* ========== helpers ========== */

function drawWalkingRadius(
  map: maplibregl.Map,
  center: [number, number],
  minutes: 5 | 10,
  serPoints: import("../utils/dataLoader").SerPointFeature[],
) {
  const radius = minutes === 5 ? 400 : 800;
  const poly = makeCirclePolygon(center, radius);

  if (map.getSource("walk-radius")) {
    (map.getSource("walk-radius") as maplibregl.GeoJSONSource).setData(poly);
  } else {
    map.addSource("walk-radius", { type: "geojson", data: poly });
    map.addLayer({
      id: "walk-radius-fill",
      type: "fill",
      source: "walk-radius",
      paint: { "fill-color": "#22c55e", "fill-opacity": 0.12 },
    });
    map.addLayer({
      id: "walk-radius-outline",
      type: "line",
      source: "walk-radius",
      paint: { "line-color": "#22c55e", "line-width": 2, "line-dasharray": [4, 2] },
    });
  }

  const ring = poly.geometry.coordinates[0] as [number, number][];
  const insideGroupIds = new Set<number>();
  for (const f of serPoints) {
    const c = f.geometry.coordinates as [number, number];
    if (pointInPolygon(c, ring)) {
      insideGroupIds.add(f.properties.groupId);
    }
  }

  const ids = Array.from(insideGroupIds);
  const inFilter: any = ["in", ["get", "groupId"], ["literal", ids]];

  if (map.getLayer("walk-hl")) {
    map.setFilter("walk-hl", inFilter);
  } else {
    map.addLayer({
      id: "walk-hl",
      type: "circle",
      source: "ser",
      filter: inFilter,
      paint: {
        "circle-radius": [
          "interpolate", ["linear"], ["zoom"],
          12, 4, 15, 7, 18, 10,
        ],
        "circle-color": "#f97316",
        "circle-opacity": 0.8,
      },
    });
  }

  const bbox = poly.bbox!;
  map.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], { padding: 40, maxZoom: 17 });
}

function applyFilters(map: maplibregl.Map, f: FilterState) {
  const zones: string[] = [];
  if (f.blue) zones.push("blue");
  if (f.green) zones.push("green");
  if (f.other) zones.push("other");
  const zoneFilter: any =
    zones.length > 0 ? ["in", ["get", "zone"], ["literal", zones]] : ["==", 1, 0];

  if (map.getLayer("ser-points")) map.setFilter("ser-points", zoneFilter);
  if (map.getLayer("meter-layer"))
    map.setLayoutProperty("meter-layer", "visibility", f.meters ? "visible" : "none");
}

function setHighlight(map: maplibregl.Map, streetRaw: string) {
  const f: any = ["==", ["get", "street"], streetRaw];
  if (map.getLayer("ser-highlight-glow")) map.setFilter("ser-highlight-glow", f);
  if (map.getLayer("ser-highlight-ring")) map.setFilter("ser-highlight-ring", f);
}

function clearHighlight(map: maplibregl.Map) {
  const f: any = ["==", ["get", "street"], "__none__"];
  if (map.getLayer("ser-highlight-glow")) map.setFilter("ser-highlight-glow", f);
  if (map.getLayer("ser-highlight-ring")) map.setFilter("ser-highlight-ring", f);
}

function clearWalkLayers(map: maplibregl.Map) {
  for (const id of ["walk-hl", "walk-radius-fill", "walk-radius-outline"]) {
    if (map.getLayer(id)) map.removeLayer(id);
  }
  if (map.getSource("walk-radius")) map.removeSource("walk-radius");
}

function removeCruiseLayers(map: maplibregl.Map, markers: maplibregl.Marker[]) {
  for (const id of ["cruise-route-line", "cruise-route-casing"]) {
    if (map.getLayer(id)) map.removeLayer(id);
  }
  if (map.getSource("cruise-route")) map.removeSource("cruise-route");
  for (const m of markers) m.remove();
}
