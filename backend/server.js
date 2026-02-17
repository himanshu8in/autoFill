const express = require("express");
const cors = require("cors");
const path = require("path");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(express.json());

// Serve frontend
app.use(express.static(path.join(__dirname, "../frontend/dashboard/dashboard/dist")));

// Root route & Catch-all for React Router
// using regex /.*/ to explicitly match everything in Express 5
app.get(/.*/, (req, res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/proxy")) {
    return next();
  }
  res.sendFile(path.join(__dirname, "../frontend/dashboard/dashboard/dist/index.html"));
});

// Postgres connection
const pool = new Pool({
  host: "localhost",
  port: 5432,
  database: "lulc_dashboard",
  user: "postgres",
  password: process.env.PG_PASSWORD || "Himanshu8521@",
});

// health check
app.get("/api/health", async (req, res) => {
  try {
    const r = await pool.query("SELECT NOW() as now");
    res.json({ ok: true, now: r.rows[0].now });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get("/api/stats/2016", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT class, feature_count, area_ha
       FROM stats_2016
       ORDER BY area_ha DESC;`
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/stats/2024", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT class, feature_count, area_ha
       FROM stats_2024
       ORDER BY area_ha DESC;`
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/stats/change", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT class, features_2016, features_2024, area_ha_2016, area_ha_2024, delta_ha
       FROM stats_change
       ORDER BY ABS(delta_ha) DESC;`
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ✅ GeoServer proxy (fixes CORS for GetFeatureInfo)
app.get("/proxy/geoserver", async (req, res) => {
  try {
    const url = req.query.url;
    if (!url) return res.status(400).send("Missing url query param");

    // if (!url.startsWith("http://localhost:8081/geoserver/")) {
    //   return res.status(403).send("Blocked: only localhost GeoServer allowed");
    // }

    const r = await fetch(url);
    res.status(r.status);
    res.setHeader("Content-Type", r.headers.get("content-type") || "application/octet-stream");

    const buf = Buffer.from(await r.arrayBuffer());
    res.send(buf);
  } catch (e) {
    res.status(500).send(e.message);
  }
});

// Bounds API
app.get("/api/bounds/:year", async (req, res) => {
  try {
    const { year } = req.params;
    const { class: className } = req.query;

    if (!className) {
      return res.status(400).json({ error: "Missing class query param" });
    }

    // Determine table based on year
    const table = year === "2016" ? "stats_2016" : year === "2024" ? "stats_2024" : null;
    if (!table) {
      return res.status(400).json({ error: "Invalid year" });
    }

    // Note: This relies on the table having a 'geom' or 'wkb_geometry' column. 
    // And assuming the stats tables might be views or tables with geometry.
    // If stats_XXXX are just summary tables without geometry, we need to query the main LULC table.
    // Let's assume the main data tables are 'lulc_2016' and 'lulc_2024'.
    
    const geomTable = `lulc_${year}`;

    const query = `
      SELECT ST_Extent(geom) as bbox 
      FROM ${geomTable} 
      WHERE class = $1
    `;
    
    // We also need to transform to 4326 if it's not already
    // ST_Extent returns BOX3D(...), we can use ST_XMin, etc. or just parse string
    // Better: ST_XMin(ST_Extent(ST_Transform(geom, 4326))), etc.
    // Even better: ST_AsGeoJSON(ST_Envelope(ST_Transform(ST_Union(geom), 4326))) is too heavy.
    // ST_Extent is an aggregate.

    const { rows } = await pool.query(`
      SELECT ST_XMin(ext) as xmin, ST_YMin(ext) as ymin, 
             ST_XMax(ext) as xmax, ST_YMax(ext) as ymax
      FROM (
        SELECT ST_Extent(ST_Transform(geom, 4326)) as ext
        FROM ${geomTable}
        WHERE class = $1
      ) as sub
    `, [className]);

    const b = rows[0];
    if (b.xmin === null) return res.json({ bounds: null });

    res.json({ bounds: [[b.xmin, b.ymin], [b.xmax, b.ymax]] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }

});

// ✅ Get all unique subclasses for autocomplete
app.get("/api/subclasses", async (req, res) => {
  try {
    // Union both years to get all possible subclasses
    // Assuming 'sub_class' column exists. If not, fallback to 'class'.
    // Or we stick to 2024 as the "current" state.
    // Let's union both to be safe.
    const query = `
      SELECT DISTINCT sub_class FROM lulc_2024
      UNION
      SELECT DISTINCT sub_class FROM lulc_2016
      ORDER BY sub_class
    `;
    const { rows } = await pool.query(query);
    res.json(rows.map(r => r.sub_class).filter(Boolean));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = 5000;
app.listen(PORT, () => {
  console.log(`API running: http://localhost:${PORT}`);
  console.log(`Health: http://localhost:${PORT}/api/health`);
  console.log(`Change: http://localhost:${PORT}/api/stats/change`);
  console.log(`Bounds: http://localhost:${PORT}/api/bounds/2016?class=Forest`);
  console.log(`Proxy:  http://localhost:${PORT}/proxy/geoserver?url=...`);
});
