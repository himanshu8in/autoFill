import React, { useEffect, useMemo, useRef, useState, Component } from "react";
import * as maptilersdk from "@maptiler/sdk";
import "@maptiler/sdk/style.css";
import Sidebar from "./Sidebar";
import AnalysisDashboard from "./AnalysisDashboard";
import Compare from "@maplibre/maplibre-gl-compare";
import "@maplibre/maplibre-gl-compare/dist/maplibre-gl-compare.css";

// Simple Error Boundary to catch render crashes
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("AnalysisDashboard Crash:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 20, color: 'red', background: '#fff' }}>
          <h3>Something went wrong.</h3>
          <pre style={{ fontSize: 10 }}>{this.state.error?.toString()}</pre>
          <button onClick={() => this.setState({ hasError: false })}>Try Again</button>
        </div>
      );
    }
    return this.props.children;
  }
}

maptilersdk.config.apiKey = "8hrORoa0pjtSFlqh6JMG";

const GEOSERVER = "http://himanshu:8081/geoserver";
const WMS_ENDPOINT = `${GEOSERVER}/wms`;
const PROXY_ENDPOINT = "http://himanshu:5000/proxy/geoserver";

const WORKSPACE = "lulc";
const LAYER_2016 = "lulc_2016";
const LAYER_2024 = "lulc_2024";

function buildWmsTileUrl({ workspace, layer, cql_filter }) {
  const params = new URLSearchParams({
    service: "WMS",
    request: "GetMap",
    version: "1.1.1",
    layers: `${workspace}:${layer}`,
    styles: "",
    format: "image/png",
    transparent: "true",
    srs: "EPSG:3857",
    width: "256",
    height: "256",
  });

  if (cql_filter) {
    params.set("cql_filter", cql_filter);
  }

  return `${WMS_ENDPOINT}?${params.toString()}&bbox={bbox-epsg-3857}`;
}

async function fetchLayerBounds4326(layerName) {
  const url = `${WMS_ENDPOINT}?service=WMS&request=GetCapabilities`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GetCapabilities failed: ${res.status}`);
  const xmlText = await res.text();

  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, "text/xml");

  const fullName = `${WORKSPACE}:${layerName}`;
  const layerNodes = Array.from(xml.getElementsByTagName("Layer"));

  const targetLayer = layerNodes.find((ln) => {
    const nameEl = ln.getElementsByTagName("Name")[0];
    return nameEl && nameEl.textContent?.trim() === fullName;
  });

  if (!targetLayer) {
    throw new Error(`Layer not found in capabilities: ${fullName}`);
  }

  const ex = targetLayer.getElementsByTagName("EX_GeographicBoundingBox")[0];
  if (!ex) {
    throw new Error(`No EX_GeographicBoundingBox for layer: ${fullName}`);
  }

  const west = parseFloat(ex.getElementsByTagName("westBoundLongitude")[0]?.textContent || "");
  const east = parseFloat(ex.getElementsByTagName("eastBoundLongitude")[0]?.textContent || "");
  const south = parseFloat(ex.getElementsByTagName("southBoundLatitude")[0]?.textContent || "");
  const north = parseFloat(ex.getElementsByTagName("northBoundLatitude")[0]?.textContent || "");

  return [
    [west, south],
    [east, north],
  ];
}

const LulcMapTiler = () => {
  const mapContainerRef = useRef(null);
  const mapBeforeRef = useRef(null);
  const mapAfterRef = useRef(null);
  const compareRef = useRef(null);
  const popupRef = useRef(null);


  const [year, setYear] = useState(2016);
  const [bounds, setBounds] = useState(null);
  const [err, setErr] = useState("");
  const [compareMode, setCompareMode] = useState(false);
  const [selectedClass, setSelectedClass] = useState(null);
  const [theme, setTheme] = useState('dark');
  const [selection, setSelection] = useState(null);

  const activeLayer = year === 2016 ? LAYER_2016 : LAYER_2024;

  const [filters, setFilters] = useState({ areaMin: "", areaMax: "", changeMin: "", changeMax: "" });

  const getWmsUrl = (layer, filterClass = null) => {
    let cql = [];
    if (filterClass) cql.push(`class='${filterClass}'`);
    if (filters.areaMin) cql.push(`area_ha >= ${filters.areaMin}`);
    if (filters.areaMax) cql.push(`area_ha <= ${filters.areaMax}`);
    
    // Note: Change % filtering on WMS might require a joined view or specific column. 
    // Omitting change % from WMS CQL for now to avoid errors, assuming it primarily filters the stats/sidebar or vector features if loaded.
    
    return buildWmsTileUrl({ 
      workspace: WORKSPACE, 
      layer: layer, 
      cql_filter: cql.length > 0 ? cql.join(" AND ") : null 
    });
  };

  const wmsTiles2016 = useMemo(() => getWmsUrl(LAYER_2016, selectedClass), [selectedClass, filters]);
  const wmsTiles2024 = useMemo(() => getWmsUrl(LAYER_2024, selectedClass), [selectedClass, filters]);
  const wmsTilesActive = useMemo(() => getWmsUrl(activeLayer, selectedClass), [activeLayer, selectedClass, filters]); // Re-fetch on filter change

  // Helper to convert LngLat to EPSG:3857 meters
  const projectTo3857 = (lng, lat) => {
    const x = (lng * 20037508.34) / 180;
    let y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180);
    y = (y * 20037508.34) / 180;
    return { x, y };
  };

  const handleClassSelect = async (className) => {
    setSelectedClass(className);
    if (!className) {
      return;
    }

    try {
      const res = await fetch(`http://himanshu:5000/api/bounds/${year}?class=${className}`);
      const data = await res.json();
      if (data.bounds) {
        const b = data.bounds;
        const boundsLngLat = new maptilersdk.LngLatBounds(
          [b[0][0], b[0][1]], // sw
          [b[1][0], b[1][1]]  // ne
        );
        
        if (mapBeforeRef.current) {
          mapBeforeRef.current.fitBounds(boundsLngLat, { padding: 50 });
        }
        if (compareMode && mapAfterRef.current) {
          mapAfterRef.current.fitBounds(boundsLngLat, { padding: 50 });
        }
      }
    } catch (e) {
      console.error("Failed to zoom to class:", e);
    }
  };

  const handleSearch = async (query, mode = 'address') => {
    if (!query) return;

    if (mode === 'address') {
      try {
        const res = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json?key=${maptilersdk.config.apiKey}`);
        const data = await res.json();
        if (data.features && data.features.length > 0) {
          const [lng, lat] = data.features[0].center;
          const target = { center: [lng, lat], zoom: 14, duration: 2000 };
          if (mapBeforeRef.current) mapBeforeRef.current.flyTo(target);
          if (compareMode && mapAfterRef.current) mapAfterRef.current.flyTo(target);
        } else {
          alert("Location not found");
        }
      } catch (e) {
        console.error("Geocoding failed:", e);
        alert("Search failed.");
      }
    } else {
      // Data/Subclass Search
      try {
        const res = await fetch(`http://himanshu:5000/api/search/subclass?q=${encodeURIComponent(query)}&year=${year}`);
        const data = await res.json();
        
        if (Array.isArray(data) && data.length > 0) {
          // If multiple results, just take the first one or the "best" match
          // Ideally we'd show a list, but sidebar UI needs more work for that. 
          // For now, let's pick the top result.
          const topResult = data[0];
          
          if (topResult.bbox) {
            const { coordinates } = topResult.bbox;
            // PostGIS ST_Extent returns a BOX2D, ST_AsGeoJSON(extent) returns Polygon.
            // coordinates is [[[x,y], ...]]
            // We need LngLatBounds
            const ring = coordinates[0];
            const bounds = ring.reduce((b, coord) => {
              return b.extend(coord);
            }, new maptilersdk.LngLatBounds(ring[0], ring[0]));

            if (mapBeforeRef.current) mapBeforeRef.current.fitBounds(bounds, { padding: 50 });
            if (compareMode && mapAfterRef.current) mapAfterRef.current.fitBounds(bounds, { padding: 50 });
          }

          // Show stats in an alert or toast for now (since Sidebar structure is rigid list)
          // Or we can invoke a callback to Sidebar to show a "Snippet"
          const msg = `Found: ${topResult.sub_class}\nTotal Area: ${parseFloat(topResult.total_area).toFixed(2)} ha\nCount: ${topResult.count}`;
          alert(msg); // Placeholder for "Stats displayed"
          
        } else {
          alert("No features found matching that name.");
        }
      } catch (e) {
        console.error("Data search failed:", e);
        alert("Search failed.");
      }
    }
  };

  const handleMapClick = async (e, mapInstance, currentYear) => {
    // Clear previous selection/popup
    setSelection(null);


    const { lng, lat } = e.lngLat;
    const point = mapInstance.project(e.lngLat);
    const container = mapInstance.getContainer();
    const width = container.clientWidth;
    const height = container.clientHeight;
    
    const bounds = mapInstance.getBounds();
    const sw = projectTo3857(bounds.getWest(), bounds.getSouth());
    const ne = projectTo3857(bounds.getEast(), bounds.getNorth());
    const bboxStr = `${sw.x},${sw.y},${ne.x},${ne.y}`;

    // Function to build fetch URL for a specific layer
    const getFeatureUrl = (layerName) => {
      const params = new URLSearchParams({
        service: "WMS",
        version: "1.1.1",
        request: "GetFeatureInfo",
        layers: `${WORKSPACE}:${layerName}`,
        query_layers: `${WORKSPACE}:${layerName}`,
        x: Math.round(point.x),
        y: Math.round(point.y),
        height: Math.round(height),
        width: Math.round(width),
        srs: "EPSG:3857",
        info_format: "application/json",
        bbox: bboxStr,
      });
      const fullUrl = `${WMS_ENDPOINT}?${params.toString()}`;
      return `${PROXY_ENDPOINT}?url=${encodeURIComponent(fullUrl)}`;
    };

    try {
      // Parallel fetch for BOTH years
      const [res16, res24] = await Promise.all([
        fetch(getFeatureUrl(LAYER_2016)),
        fetch(getFeatureUrl(LAYER_2024))
      ]);

      const data16 = await res16.json();
      const data24 = await res24.json();

      let address = "Loading address...";
      
      // Async fetch address (don't block the main UI interaction too long if possible, 
      // but here we wait to show everything together for cleaner state)
      try {
        const geoRes = await fetch(`https://api.maptiler.com/geocoding/${lng},${lat}.json?key=${maptilersdk.config.apiKey}`);
        const geoData = await geoRes.json();
        if (geoData.features && geoData.features.length > 0) {
          address = geoData.features[0].place_name;
        } else {
          address = "Unknown Location";
        }
      } catch (e) {
        console.error("Geocoding failed", e);
        address = "Address unavailable";
      }

      if (data16.features?.length > 0 || data24.features?.length > 0) {
        // Set selection state to trigger AnalysisPanel
        setSelection({
          lat, lng,
          feature2016: data16,
          feature2024: data24,
          year: currentYear,
          address: address
        });

        // Trigger resize shortly after state change to match CSS transition
        setTimeout(() => {
          if(mapBeforeRef.current) mapBeforeRef.current.resize();
          if(mapAfterRef.current) mapAfterRef.current.resize();
        }, 450);

        // Center map on selection to prevent popup clipping
        mapInstance.flyTo({
          center: [lng, lat],
          padding: { bottom: 200 }, // Add padding to push center up, away from dashboard
          speed: 1.5,
          curve: 1
        });

        // Create detailed popup content
        const feat = data24.features?.[0] || data16.features?.[0];
        if (feat) {
           try {
             const p = feat.properties;
             // Improved Attribute Sniffing
             const cls = p.class || p.CLASS || p.Class || p.LULC_TYPE || p.lulc_type || p.Name || p.NAME || p.GRAY_INDEX || "Unclassified";
             const areaVal = p.area_ha || p.Area || p.AREA || p.Shape_Area || 0;
             const area = parseFloat(areaVal);

             // Only show area if > 0
             const areaHtml = area > 0 
               ? `<div style="margin-top: 2px; color: #555;">${area.toFixed(2)} ha</div>` 
               : '';
             
             // Remove existing popup if any
             if (popupRef.current) popupRef.current.remove();

             const newPopup = new maptilersdk.Popup({ closeButton: false, className: 'quick-popup' })
               .setLngLat([lng, lat])
               .setHTML(`
                  <div style="font-family: Inter, sans-serif; font-size: 12px; color: #333;">
                     <strong style="color: #1e3a8a; text-transform: uppercase;">${cls}</strong>
                     ${areaHtml}
                  </div>
               `)
               .addTo(mapInstance);
             
             popupRef.current = newPopup;
           } catch (popupErr) {
             console.error("Popup failed:", popupErr);
           }
        }

      }

    } catch (err) {
      console.error("GetFeatureInfo failed:", err);
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Determine initial style
    const initialStyle = theme === 'dark' ? maptilersdk.MapStyle.HYBRID : maptilersdk.MapStyle.STREETS;

    if (compareMode) {
      const beforeContainer = document.createElement('div');
      beforeContainer.id = 'before';
      beforeContainer.style.position = 'absolute';
      beforeContainer.style.top = '0';
      beforeContainer.style.bottom = '0';
      beforeContainer.style.width = '100%';
      
      const afterContainer = document.createElement('div');
      afterContainer.id = 'after';
      afterContainer.style.position = 'absolute';
      afterContainer.style.top = '0';
      afterContainer.style.bottom = '0';
      afterContainer.style.width = '100%';

      mapContainerRef.current.appendChild(beforeContainer);
      mapContainerRef.current.appendChild(afterContainer);

      const beforeMap = new maptilersdk.Map({
        container: beforeContainer,
        style: initialStyle,
        center: [78.9, 22.5],
        zoom: 4.5,
      });

      const afterMap = new maptilersdk.Map({
        container: afterContainer,
        style: initialStyle,
        center: [78.9, 22.5],
        zoom: 4.5,
      });

      mapBeforeRef.current = beforeMap;
      mapAfterRef.current = afterMap;

      compareRef.current = new Compare(beforeMap, afterMap, mapContainerRef.current, {});

      beforeMap.on('load', () => {
        beforeMap.addSource("lulc-2016", { type: "raster", tiles: [wmsTiles2016], tileSize: 256 });
        beforeMap.addLayer({ id: "lulc-2016-layer", type: "raster", source: "lulc-2016" });
      });

      afterMap.on('load', () => {
        afterMap.addSource("lulc-2024", { type: "raster", tiles: [wmsTiles2024], tileSize: 256 });
        afterMap.addLayer({ id: "lulc-2024-layer", type: "raster", source: "lulc-2024" });
      });

      beforeMap.on('click', (e) => handleMapClick(e, beforeMap, 2016));
      afterMap.on('click', (e) => handleMapClick(e, afterMap, 2024));

      return () => {
        compareRef.current?.remove();
        beforeMap.remove();
        afterMap.remove();
        if (mapContainerRef.current) mapContainerRef.current.innerHTML = '';
      };
    } else {
      const map = new maptilersdk.Map({
        container: mapContainerRef.current,
        style: initialStyle,
        center: [78.9, 22.5],
        zoom: 4.5,
      });

      map.addControl(new maptilersdk.NavigationControl(), "bottom-right");
      mapBeforeRef.current = map;

      map.on('load', () => {
        map.addSource("lulc-wms", { type: "raster", tiles: [wmsTilesActive], tileSize: 256 });
        map.addLayer({ id: "lulc-wms-layer", type: "raster", source: "lulc-wms" });
      });

      map.on('click', (e) => handleMapClick(e, map, year));

      return () => {
        map.remove();
        if (mapContainerRef.current) mapContainerRef.current.innerHTML = '';
      };
    }
  }, [compareMode]);

  // Handle Theme Change
  useEffect(() => {
    // User requested colorful map, so we use HYBRID (Satellite) for dark mode or specific colorful style
    const style = theme === 'dark' ? maptilersdk.MapStyle.HYBRID : maptilersdk.MapStyle.STREETS;
    if (mapBeforeRef.current) mapBeforeRef.current.setStyle(style);
    if (mapAfterRef.current) mapAfterRef.current.setStyle(style);

    // Re-add layers after style change (styles overwrite layers)
    const restoreLayers = (map, sourceId, layerId, tiles) => {
      map.once('style.load', () => {
        if (!map.getSource(sourceId)) {
          map.addSource(sourceId, { type: "raster", tiles: tiles, tileSize: 256 });
        }
        if (!map.getLayer(layerId)) {
          map.addLayer({ id: layerId, type: "raster", source: sourceId });
        }
      });
    };

    if (mapBeforeRef.current) {
      if (compareMode) {
        restoreLayers(mapBeforeRef.current, "lulc-2016", "lulc-2016-layer", [wmsTiles2016]);
        if (mapAfterRef.current) {
          restoreLayers(mapAfterRef.current, "lulc-2024", "lulc-2024-layer", [wmsTiles2024]);
        }
      } else {
        restoreLayers(mapBeforeRef.current, "lulc-wms", "lulc-wms-layer", [wmsTilesActive]);
      }
    }

  }, [theme, compareMode, wmsTiles2016, wmsTiles2024, wmsTilesActive]);



  // Sync year changes in single mode
  useEffect(() => {
    if (!compareMode && mapBeforeRef.current && mapBeforeRef.current.isStyleLoaded()) {
      const map = mapBeforeRef.current;
      if (map.getLayer("lulc-wms-layer")) map.removeLayer("lulc-wms-layer");
      if (map.getSource("lulc-wms")) map.removeSource("lulc-wms");

      map.addSource("lulc-wms", { type: "raster", tiles: [wmsTilesActive], tileSize: 256 });
      map.addLayer({ id: "lulc-wms-layer", type: "raster", source: "lulc-wms" });
    }
  }, [wmsTilesActive, compareMode]);

  // Fetch bounds
  useEffect(() => {
    let cancelled = false;
    fetchLayerBounds4326(activeLayer).then((b) => {
      if (!cancelled) setBounds(b);
    });
    return () => { cancelled = true; };
  }, [activeLayer]);

  // Apply bounds
  useEffect(() => {
    if (bounds && mapBeforeRef.current) {
      mapBeforeRef.current.fitBounds(bounds, { padding: 20, duration: 0 });
      if (compareMode && mapAfterRef.current) {
        mapAfterRef.current.fitBounds(bounds, { padding: 20, duration: 0 });
      }
    }
  }, [bounds, compareMode]);

  // 3D Terrain Mode Logic
  const [is3D, setIs3D] = useState(false);

  useEffect(() => {
    const maps = [];
    if (mapBeforeRef.current) maps.push(mapBeforeRef.current);
    if (mapAfterRef.current) maps.push(mapAfterRef.current);

    maps.forEach((map) => {
      if (!map.getStyle()) return;

      // Add Terrain Source if missing
      if (!map.getSource("maptiler-terrain")) {
        map.addSource("maptiler-terrain", {
          type: "raster-dem",
          url: "https://api.maptiler.com/tiles/terrain-rgb/tiles.json?key=8hrORoa0pjtSFlqh6JMG",
          tileSize: 512,
          maxzoom: 12
        });
      }

      // Toggle Terrain and Pitch
      if (is3D) {
        map.setTerrain({ source: "maptiler-terrain", exaggeration: 1.5 });
        map.easeTo({ pitch: 60, bearing: -10, duration: 1500 });
      } else {
        map.setTerrain(null);
        map.easeTo({ pitch: 0, bearing: 0, duration: 1500 });
      }
    });
  }, [is3D, compareMode, theme]); // Re-run if maps are recreated or theme changes

  // --- Instant Hover Tooltip Logic ---
  const [hoverInfo, setHoverInfo] = useState(null);
  const hoverTimeout = useRef(null);

  useEffect(() => {
    if(!mapBeforeRef.current) return;

    const map = mapBeforeRef.current;
    
    const onMouseMove = (e) => {
      // Clear previous timeout
      if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
      
      // Hide tooltip if moving
      setHoverInfo(null);
      
      // Debounce fetch (Wait 200ms stop)
      hoverTimeout.current = setTimeout(async () => {
        const { lng, lat } = e.lngLat;
        const point = map.project(e.lngLat);
        const container = map.getContainer();
        const width = container.clientWidth;
        const height = container.clientHeight;
        const bounds = map.getBounds();
        
        // Project to 3857 for WMS
        const sw = projectTo3857(bounds.getWest(), bounds.getSouth());
        const ne = projectTo3857(bounds.getEast(), bounds.getNorth());
        const bboxStr = `${sw.x},${sw.y},${ne.x},${ne.y}`;

        // Build URL
        const params = new URLSearchParams({
          service: "WMS",
          version: "1.1.1",
          request: "GetFeatureInfo",
          layers: `${WORKSPACE}:${activeLayer}`,
          query_layers: `${WORKSPACE}:${activeLayer}`,
          x: Math.round(point.x),
          y: Math.round(point.y),
          height: Math.round(height),
          width: Math.round(width),
          srs: "EPSG:3857",
          info_format: "application/json",
          bbox: bboxStr,
        });
        const url = `${PROXY_ENDPOINT}?url=${encodeURIComponent(`${WMS_ENDPOINT}?${params.toString()}`)}`;

        try {
          const res = await fetch(url);
          const data = await res.json();
          if (data.features && data.features.length > 0) {
            const props = data.features[0].properties;
            // Find class name (keys might vary slightly, usually GRAY_INDEX or PALETTE_INDEX or custom)
            // Based on previous code, let's look for known keys or assume it's "class" or similar
            // Debug: console.log(props);
            // Assuming 'GRAY_INDEX' maps to class or similar. Wait, in previous artifacts user used `data` directly.
            // Let's deduce class from properties if possible, or just show relevant property.
            // Actually, usually it returns the raster value.
            // If the user's server returns class names directly (e.g. from a categorized layer), use that.
            // For now, let's try to grab the first string property or specific 'class_name' if exists.
            
            const keys = Object.keys(props);
            const label = keys.find(k => k.toLowerCase().includes('class')) ? props[keys.find(k => k.toLowerCase().includes('class'))] : (props['GRAY_INDEX'] || props['Pixel Value']);
            
            if(label) {
               setHoverInfo({
                 x: e.point.x,
                 y: e.point.y,
                 label: label,
                 lng, lat
               });
            }
          }
        } catch (_err) {
          // ignore hover errors
        }
      }, 150); // 150ms delay for "Instant" feel
    };

    const onMouseOut = () => {
      if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
      setHoverInfo(null);
    };

    map.on('mousemove', onMouseMove);
    map.on('mouseout', onMouseOut);

    return () => {
      map.off('mousemove', onMouseMove);
      map.off('mouseout', onMouseOut);
    };
  }, [activeLayer]);
  return (
    <div style={{ display: "flex", height: "100vh", width: "100vw", overflow: "hidden", background: theme === "dark" ? "#111" : "#f0f0f0" }}>
      <style jsx global>{`
        /* Neon Slider Styling */
        .maplibregl-compare .compare-swiper-vertical {
          background-color: #00f3ff !important;
          box-shadow: 0 0 10px #00f3ff, 0 0 20px #00f3ff !important;
          width: 4px !important;
        }
        .maplibregl-compare {
          z-index: 5 !important;
        }
        /* Custom Handle */
        .maplibregl-compare .compare-swiper-vertical::after {
          content: "↔";
          display: flex;
          align-items: center;
          justify-content: center;
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 30px;
          height: 30px;
          background: #111;
          border: 2px solid #00f3ff;
          border-radius: 50%;
          color: #00f3ff;
          font-weight: bold;
          font-size: 14px;
          box-shadow: 0 0 15px #00f3ff;
        }
      `}</style>
      <Sidebar 
        year={year} 
        activeClass={selectedClass} 
        onClassSelect={handleClassSelect} 
        theme={theme} 
        onSearch={handleSearch}
        onFilterChange={setFilters}
      />

      {/* Main Content Area: Flex Column */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", position: "relative", height: "100%", overflow: "hidden" }}>
        
        {/* Map Area */}
        <div style={{ 
            flex: selection ? "1" : "1 0 100%", 
            width: selection ? "98%" : "100%", 
            margin: selection ? "10px auto 10px" : "0",
            position: "relative", 
            transition: "all 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
            borderRadius: selection ? "16px" : "0",
            border: selection ? (theme === "dark" ? "1px solid #333" : "1px solid #ddd") : "none",
            overflow: "hidden",
            boxShadow: selection ? "0 4px 20px rgba(0,0,0,0.2)" : "none",
            zIndex: 1
        }}>
          {/* Floating Control Dock */}
          <div style={{
            position: "absolute",
            zIndex: 10,
            top: 20,
            left: 20,
            transform: "none",
            background: theme === "dark" ? "rgba(20, 20, 20, 0.6)" : "rgba(255, 255, 255, 0.8)",
            backdropFilter: "blur(16px)",
            border: theme === "dark" ? "1px solid rgba(255, 255, 255, 0.1)" : "1px solid rgba(255, 255, 255, 0.4)",
            borderRadius: 24,
            padding: "8px 12px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            boxShadow: theme === "dark" ? "0 8px 32px rgba(0,0,0,0.4)" : "0 8px 32px rgba(0,0,0,0.1)",
            transition: "all 0.3s ease"
          }}>
            
            {/* Year Segmented Control */}
            {!compareMode && (
              <div style={{
                background: theme === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.05)",
                borderRadius: 18,
                padding: 4,
                display: "flex",
                marginRight: 8
              }}>
                <button onClick={() => setYear(2016)} style={dockBtn(year === 2016, theme)}>2016</button>
                <button onClick={() => setYear(2024)} style={dockBtn(year === 2024, theme)}>2024</button>
              </div>
            )}

            {/* Icons Group */}
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              
              {/* Compare Toggle */}
              <button 
                onClick={() => setCompareMode(!compareMode)}
                style={iconBtn(compareMode, theme)}
                title="Split Comparison"
              >
                Split
              </button>

              {/* 3D Toggle */}
              <button 
                onClick={() => setIs3D(!is3D)}
                style={iconBtn(is3D, theme)}
                title="3D Terrain Mode"
              >
                3D
              </button>

              {/* Theme Toggle */}
              <button 
                onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                style={iconBtn(false, theme)}
                title="Toggle Theme"
              >
                {theme === "light" ? "🌙" : "☀️"}
              </button>
            </div>

          </div>

          {/* Map Tools (Top Right) */}
          <div style={{
            position: "absolute",
            zIndex: 10,
            top: 20,
            right: 20,
            background: theme === "dark" ? "rgba(20, 20, 20, 0.6)" : "rgba(255, 255, 255, 0.8)",
            backdropFilter: "blur(16px)",
            border: theme === "dark" ? "1px solid rgba(255, 255, 255, 0.1)" : "1px solid rgba(255, 255, 255, 0.4)",
            borderRadius: 24,
            padding: "8px 12px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            boxShadow: theme === "dark" ? "0 8px 32px rgba(0,0,0,0.4)" : "0 8px 32px rgba(0,0,0,0.1)",
          }}>
             {/* Zoom to Extent */}
             <button
               onClick={() => {
                 if (bounds && mapBeforeRef.current) {
                   mapBeforeRef.current.fitBounds(bounds, { padding: 20 });
                   if (compareMode && mapAfterRef.current) mapAfterRef.current.fitBounds(bounds, { padding: 20 });
                 }
               }}
               title="Zoom to Extent"
               style={iconBtn(false, theme)}
             >
               <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                 <polyline points="15 3 21 3 21 9"></polyline>
                 <polyline points="9 21 3 21 3 15"></polyline>
                 <line x1="21" y1="3" x2="14" y2="10"></line>
                 <line x1="3" y1="21" x2="10" y2="14"></line>
               </svg>
             </button>

             {/* Reset Layer */}
             <button
               onClick={() => {
                 setSelectedClass(null);
                 setFilters({ areaMin: "", areaMax: "", changeMin: "", changeMax: "" });
               }}
               title="Reset Layer Filters"
               style={iconBtn(false, theme)}
             >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3h18v18H3z"></path>
                  <path d="M12 8v8"></path>
                  <path d="M8 12h8"></path>
                </svg>
             </button>

             {/* Refresh Map */}
             <button
               onClick={() => {
                 // 1. Reset View (DISABLED per user request: Keep current view)
                 // const target = { center: [78.9, 22.5], zoom: 4.5, pitch: 0, bearing: 0, duration: 1500 };
                 
                 if(mapBeforeRef.current) {
                    // mapBeforeRef.current.flyTo(target);
                    // Force resize ensures full container usage without changing center/zoom
                    mapBeforeRef.current.resize(); 
                 }
                 if(mapAfterRef.current) {
                    // mapAfterRef.current.flyTo(target);
                    mapAfterRef.current.resize();
                 }

                 // 2. Reset State
                 setSelection(null);
                 setFilters({ areaMin: "", areaMax: "", changeMin: "", changeMax: "" });
                 setSelectedClass(null);
                 setIs3D(false);
                 setCompareMode(false);
                 
                 // 3. Clear Popup
                 if(popupRef.current) {
                    popupRef.current.remove();
                    popupRef.current = null;
                 }
               }}
               title="Reset Filters (Keep View)"
               style={iconBtn(false, theme)}
             >
               <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                 <path d="M23 4v6h-6"></path>
                 <path d="M1 20v-6h6"></path>
                 <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
               </svg>
             </button>

             {/* Full Screen */}
             <button
               onClick={() => {
                 if (!document.fullscreenElement) {
                   document.documentElement.requestFullscreen();
                 } else {
                   if (document.exitFullscreen) {
                     document.exitFullscreen();
                   }
                 }
               }}
               title="Toggle Full Screen"
               style={iconBtn(false, theme)}
             >
               <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>
               </svg>
             </button>
          </div>



          {/* Instant Hover Tooltip */}
          {hoverInfo && !selection && (
             <div style={{
               position: "absolute",
               left: hoverInfo.x + 15,
               top: hoverInfo.y + 15,
               background: theme === "dark" ? "rgba(0,0,0,0.8)" : "rgba(255,255,255,0.9)",
               backdropFilter: "blur(4px)",
               padding: "6px 12px",
               borderRadius: 8,
               border: theme === "dark" ? "1px solid #444" : "1px solid #ccc",
               color: theme === "dark" ? "#fff" : "#000",
               fontSize: 12,
               fontWeight: 600,
               pointerEvents: "none",
               zIndex: 20,
               boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
               display: "flex",
               alignItems: "center",
               gap: 6
             }}>
               <div style={{width: 8, height: 8, borderRadius: "50%", background: "#00f3ff", boxShadow: "0 0 8px #00f3ff"}}></div>
               {hoverInfo.label}
             </div>
          )}

          <div ref={mapContainerRef} style={{ height: "100%", width: "100%", cursor: "crosshair" }} />
        </div>

        {/* Bottom Analysis Dashboard Container */}
        <div style={{ 
          flex: selection ? "0 0 40%" : "0 0 0%", 
          transition: "flex-basis 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
          overflow: "hidden",
          position: "relative",
          zIndex: 2,
          paddingBottom: selection ? 0 : 0 
        }}>
          {selection && (
            <ErrorBoundary>
              <AnalysisDashboard 
                data={selection} 
                onClose={() => {
                  setSelection(null);
                  // Trigger explicit resize after transition for MapLibre
                  setTimeout(() => {
                    if(mapBeforeRef.current) mapBeforeRef.current.resize();
                    if(mapAfterRef.current) mapAfterRef.current.resize();
                  }, 450);
                }} 
                theme={theme}
              />
            </ErrorBoundary>
          )}
        </div>
      </div>
    </div>
  );
};

function dockBtn(active, theme) {
  return {
    padding: "6px 16px",
    borderRadius: 14,
    border: "none",
    background: active ? (theme === 'dark' ? "#fff" : "#111") : "transparent",
    color: active ? (theme === 'dark' ? "#000" : "#fff") : (theme === 'dark' ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.6)"),
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600,
    transition: "all 0.2s ease",
  };
}

function iconBtn(active, theme) {
  return {
    minWidth: 40,
    height: 40,
    padding: "0 12px",
    borderRadius: 20,
    border: active ? "2px solid #00f3ff" : (theme === 'dark' ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(0,0,0,0.1)"),
    background: active ? "rgba(0, 243, 255, 0.1)" : (theme === 'dark' ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.5)"),
    color: active ? "#00f3ff" : (theme === 'dark' ? "#fff" : "#333"),
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
    boxShadow: active ? "0 0 15px rgba(0, 243, 255, 0.3)" : "none",
    fontSize: "12px",
    fontWeight: 600,
  };
}





export default LulcMapTiler;
