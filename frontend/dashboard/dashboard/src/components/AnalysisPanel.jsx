import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, CartesianGrid } from 'recharts';

const AnalysisPanel = ({ data, onClose, theme }) => {
  if (!data) return null;

  const { feature2016, feature2024, year, lat, lng } = data;

  // Extract props safely
  const getProps = (feat) => feat?.features?.[0]?.properties || {};
  
  const props16 = getProps(feature2016);
  const props24 = getProps(feature2024);

  const getClass = (p) => p.class || p.CLASS || p.Class || p.LULC_TYPE || "Unknown";
  const getArea = (p) => {
    // Greedy search for area
    const key = Object.keys(p).find(k => k.toLowerCase().includes("area"));
    return key ? (typeof p[key] === 'number' ? p[key] : parseFloat(p[key])) : 0;
  };

  const class16 = getClass(props16);
  const class24 = getClass(props24);
  const area16 = getArea(props16);
  const area24 = getArea(props24);

  /* CLASS-SPECIFIC YEAR PALETTES */
  const getClassYearColor = (cls, year) => {
    const normalize = (s) => s?.toString().toLowerCase() || "";
    const name = normalize(cls);
    
    // Format: [2016_Color (Dark/Deep), 2024_Color (Bright/Neon)]
    const palettes = {
      forest: ["#14532d", "#4ade80"],      // Dark Green -> Neon Green
      agriculture: ["#713f12", "#facc15"], // Dark Brown -> Bright Yellow
      urban: ["#7f1d1d", "#f87171"],       // Dark Red -> Bright Coral
      water: ["#1e3a8a", "#60a5fa"],       // Deep Blue -> Bright Blue
      barren: ["#44403c", "#a8a29e"],      // Dark Warm Grey -> Light Warm Grey
      shrubland: ["#365314", "#a3e635"],   // Dark Lime -> Bright Lime
      grassland: ["#064e3b", "#34d399"],   // Dark Emerald -> Bright Emerald
      wetland: ["#164e63", "#22d3ee"],     // Dark Cyan -> Bright Cyan
      snow: ["#1e293b", "#e2e8f0"],        // Dark Slate -> Light Slate
      built: ["#881337", "#fb7185"],       // Dark Rose -> Bright Rose
    };

    const match = Object.keys(palettes).find(k => name.includes(k));
    if (match) {
      return year === 2016 ? palettes[match][0] : palettes[match][1];
    }

    // Fallback: Generate dynamic color from name hash
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
       hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const c = (hash & 0x00FFFFFF).toString(16).toUpperCase();
    const hex = '#' + "00000".substring(0, 6 - c.length) + c;
    
    // Convert hex to rgb for opacity handling
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);

    // 2016 = Darker/Alpha 0.6, 2024 = Full/Bright
    // Note: Using opacity on dark background implies "dimmer", on light implies "lighter".
    // Better to just hard-darken RGB for 2016 to be safe on all themes.
    if (year === 2024) return hex;
    return `rgb(${Math.floor(r*0.6)}, ${Math.floor(g*0.6)}, ${Math.floor(b*0.6)})`;
  };

  const chartData = [
    { name: '2016', area: area16, fill: getClassYearColor(class16, 2016) },
    { name: '2024', area: area24, fill: getClassYearColor(class24, 2024) },
  ];

  const hasChanged = class16 !== class24;
  const isDark = theme === 'dark';

  // Helper to get rich attributes from either year (prefer 2024, fallback to 2016)
  const getRichProp = (key) => props24[key] || props16[key];
  
  const featureName = getRichProp('name') || getRichProp('NAME');
  const subClass = getRichProp('sub_class') || getRichProp('SUB_CLASS');
  const village = getRichProp('village_na') || getRichProp('VILLAGE_NA');
  const tehsil = getRichProp('tehsil_nam') || getRichProp('TEHSIL_NAM');
  const district = getRichProp('district_n') || getRichProp('DISTRICT_N');
  
  const locationStr = [village, tehsil, district].filter(Boolean).join(', ');

  // Determine if we have enough info to show the rich summary
  const hasRichInfo = Boolean(featureName || subClass || locationStr);

  return (
    <div className="analysis-panel animate-slide-down">
      <div className="panel-header">
        <div>
          <h3>Location Analysis</h3>
          <p style={{fontSize: 12, opacity: 0.7, margin: '4px 0 0 0', maxWidth: '220px'}}>
             {data.address || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}
          </p>
        </div>
        <button onClick={onClose} className="close-btn">×</button>
      </div>

      {/* Rich Details Summary */}
      {hasRichInfo && (
        <div className="details-container">
        <h4>Full Feature Details</h4>
        <div className="features-grid">
          <div className="feature-col">
            <h5>2016 Properties</h5>
            <InteractiveProps props={props16} isDark={isDark} />
          </div>
          <div className="feature-col">
            <h5>2024 Properties</h5>
            <InteractiveProps props={props24} isDark={isDark} />
          </div>
        </div>
      </div>
      )}

      <div className="transition-view">
        <div className="year-stat">
          <span className="year-label">2016</span>
          <span className="class-label" style={{ color: getClassColor(class16) }}>{class16}</span>
          <span className="area-label">{area16.toFixed(2)} ha</span>
        </div>
        
        <div className="arrow">→</div>

        <div className="year-stat">
          <span className="year-label">2024</span>
          <span className="class-label" style={{ color: getClassColor(class24) }}>{class24}</span>
          <span className="area-label">{area24.toFixed(2)} ha</span>
        </div>
      </div>

      {hasChanged && (
        <div className="change-alert">
          LULC change detected: <b>{class16}</b> to <b>{class24}</b>
        </div>
      )}

      <div className="chart-container">
        <h4>Area Comparison (ha)</h4>
        
        {/* Dynamic Legend for Class-Specific Years */}
        <div style={{ display: 'flex', gap: '12px', fontSize: '10px', marginBottom: '8px', opacity: 0.9 }}>
           <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <div style={{ width: 8, height: 8, borderRadius: 2, background: chartData[0].fill }}></div>
              <span>2016 ({class16})</span>
           </div>
           <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <div style={{ width: 8, height: 8, borderRadius: 2, background: chartData[1].fill }}></div>
              <span>2024 ({class24})</span>
           </div>
        </div>

        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
             <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? "#444" : "#eee"} />
             <XAxis type="number" hide />
             <YAxis dataKey="name" type="category" width={40} tick={{ fill: isDark ? '#ddd' : '#666', fontSize: 12 }} axisLine={false} tickLine={false}/>
             <Tooltip 
               cursor={{fill: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}}
               contentStyle={{ 
                 background: isDark ? 'rgba(30,30,30,0.95)' : 'rgba(255,255,255,0.95)', 
                 border: 'none', 
                 borderRadius: 8,
                 boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
               }}
               labelStyle={{ color: isDark ? '#fff' : '#000' }}
             />
             <Bar dataKey="area" radius={[0, 4, 4, 0]} barSize={20}>
               {chartData.map((entry, index) => (
                 <Cell key={`cell-${index}`} fill={entry.fill} />
               ))}
             </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

        .rich-details {
          margin-bottom: 20px;
          background: ${isDark ? 'rgba(255,255,255,0.05)' : '#f0f4f8'};
          padding: 12px;
          border-radius: 12px;
          border-left: 4px solid ${getClassColor(class24)};
        }

        .feature-name {
          font-weight: 700;
          font-size: 14px;
          margin-bottom: 2px;
          line-height: 1.3;
        }

        .feature-sub {
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          opacity: 0.8;
          font-weight: 600;
          margin-bottom: 6px;
          color: ${isDark ? '#aaa' : '#555'};
        }

        .feature-loc {
          font-size: 11px;
          opacity: 0.7;
          display: flex;
          gap: 6px;
          align-items: center;
          line-height: 1.4;
        }

        .chart-container h4, .details-container h4 {
          margin: 0 0 10px 0;
          font-size: 13px;
          opacity: 0.8;
          font-weight: 600;
        }

        .details-container {
          margin-top: 20px;
          border-top: 1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)'};
          padding-top: 15px;
        }
        
        .features-grid {
          display: flex;
          gap: 10px;
        }
        
        .feature-col {
          flex: 1;
          min-width: 0;
        }
        
        .feature-col h5 {
          margin: 0 0 10px 0;
          font-size: 11px;
          opacity: 0.6;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          text-align: center;
        }

        /* Interactive Props Styles */
        .prop-group {
          margin-bottom: 12px;
          background: ${isDark ? 'rgba(255,255,255,0.03)' : '#fff'};
          border: 1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)'};
          border-radius: 8px;
          overflow: hidden;
        }

        .group-header {
          padding: 6px 10px;
          background: ${isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9'};
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          color: ${isDark ? '#aaa' : '#666'};
          letter-spacing: 0.5px;
          border-bottom: 1px solid ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'};
        }

        .prop-row {
          display: flex;
          justify-content: space-between;
          padding: 6px 10px;
          border-bottom: 1px solid ${isDark ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.03)'};
          font-size: 11px;
        }
        .prop-row:last-child { border-bottom: none; }

        .prop-key { opacity: 0.6; }
        .prop-val { font-weight: 500; text-align: right; }

        .badge {
          display: inline-block;
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 10px;
          font-weight: 600;
          background: ${isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0'};
          color: ${isDark ? '#eee' : '#334155'};
        }
      `}</style>
    </div>
  );
};

const InteractiveProps = ({ props, isDark }) => {
  if (!props || Object.keys(props).length === 0) {
    return <div style={{fontSize: 10, opacity: 0.5, fontStyle: 'italic', textAlign: 'center', padding: 10}}>No Data</div>;
  }

  // Group Definitions
  const GROUPS = {
    Location: ['village_na', 'tehsil_nam', 'district_n', 'city_name', 'zone_name', 'state_name'],
    Identity: ['name', 'class', 'sub_class', 'code', 'label', 'status', 'category'],
    Technical: ['gid', 'area', 'shape_leng', 'shape_area', 'perimeter', 'objectid']
  };

  const getGroup = (key) => {
    const k = key.toLowerCase();
    for (const [group, keys] of Object.entries(GROUPS)) {
      if (keys.some(gKey => k.includes(gKey))) return group;
    }
    return 'Other';
  };

  const grouped = {};
  const ignoredKeys = ['bbox', 'the_geom', 'geometry', 'geom'];

  Object.entries(props).forEach(([key, val]) => {
    if (ignoredKeys.includes(key.toLowerCase()) || val === null || val === '') return;
    const group = getGroup(key);
    if (!grouped[group]) grouped[group] = [];
    grouped[group].push({ key, val });
  });

  // Render logic
  return (
    <div className="interactive-props">
      {['Location', 'Identity', 'Technical', 'Other'].map(group => {
        const items = grouped[group];
        if (!items || items.length === 0) return null;

        return (
          <div key={group} className="prop-group">
            <div className="group-header">
               {group === 'Location' && '📍 '}
               {group === 'Identity' && '🏷️ '}
               {group === 'Technical' && '⚙️ '}
               {group === 'Other' && '📝 '}
               {group}
            </div>
            {items.map(({ key, val }) => (
              <div key={key} className="prop-row">
                <span className="prop-key" title={key}>{formatKey(key)}</span>
                <span className="prop-val">
                  {isBadge(key) ? <span className="badge">{val}</span> : val}
                </span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
};

// Helpers
const formatKey = (key) => {
  return key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()).replace('Na', '').replace('Nam', '');
};

const isBadge = (key) => {
  const k = key.toLowerCase();
  return k.includes('class') || k.includes('status') || k.includes('code') || k.includes('label');
};

const getClassColor = (name) => {
  const colors = {
    Forest: "#2d5a27",
    Agriculture: "#e6d07e",
    Urban: "#e61a1a",
    Water: "#1a7ae6",
    Barren: "#997d66",
    Shrubland: "#8db37d",
  };
  return colors[name] || "#888";
};

export default AnalysisPanel;
