import React, { useEffect, useState } from "react";

// --- Components ---

const AnimatedCounter = ({ end, duration = 1000, suffix = "" }) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let startTimestamp = null;
    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / duration, 1);
      const easeProgress = 1 - Math.pow(1 - progress, 3);
      setCount(easeProgress * end);
      if (progress < 1) {
        window.requestAnimationFrame(step);
      }
    };
    window.requestAnimationFrame(step);
  }, [end, duration]);

  return <span>{Math.floor(count).toLocaleString()}{suffix}</span>;
};

const SkeletonCard = ({ theme, isDark }) => (
  <div style={{
    background: isDark ? '#1e293b' : '#fff',
    borderRadius: 0,
    padding: 12,
    marginBottom: 8,
    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
    borderLeft: `4px solid ${isDark ? '#334155' : '#cbd5e1'}` 
  }}>
    <div className="skeleton-line" style={{ width: '60%', height: 16, marginBottom: 8 }}></div>
    <div className="skeleton-line" style={{ width: '40%', height: 12 }}></div>
  </div>
);

const Sidebar = ({ year, onClassSelect, activeClass, theme, onSearch }) => {
  const [stats, setStats] = useState([]);
  const [loading, setLoading] = useState(true);
  const isDark = theme === 'dark';

  // IPS Colors
  const IPS_BLUE = "#1e3a8a"; 
  const TEXT_MAIN = isDark ? "#e2e8f0" : "#0f172a";
  const TEXT_SEC = isDark ? "#94a3b8" : "#64748b";

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      await new Promise(r => setTimeout(r, 600)); 
      try {
        const res = await fetch(`http://himanshu:5000/api/stats/${year}`);
        const data = await res.json();
        setStats(data);
      } catch (err) {
        console.error("Failed to fetch stats:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, [year]);

  return (
    <div className="sidebar-container animate-slide-left">
      <div className="sidebar-header">
        <div className="emblem">🏛️</div>
        <div>
           <h2>LULC <span style={{fontWeight: 300}}>EXPLORER</span></h2>
           <p className="subtitle">OFFICIAL DATASET {year}</p>
        </div>
      </div>

      <div className="filter-bar">
         {activeClass && (
            <button 
              onClick={() => onClassSelect && onClassSelect(null)}
              className="reset-btn"
            >
              × CLEAR FILTER ({activeClass})
            </button>
         )}
      </div>

      <div className="stats-list">
        {loading ? (
          <>
            {[1, 2, 3, 4, 5, 6].map(i => <SkeletonCard key={i} isDark={isDark} />)}
          </>
        ) : (
          stats.map((item, idx) => (
            <button
              key={idx}
              className={`stat-btn ${activeClass === item.class ? 'active' : ''}`}
              onClick={() => onClassSelect && onClassSelect(activeClass === item.class ? null : item.class)}
              style={{
                borderColor: activeClass === item.class ? getClassColor(item.class) : 'transparent',
                borderLeftColor: getClassColor(item.class),
                animationDelay: `${idx * 0.05}s`
              }}
              title="Click to Zoom & Filter"
            >
              <div className="btn-content">
                <div className="btn-header">
                   <span className="class-name">{item.class}</span>
                   {activeClass === item.class && <span className="zoom-badge">ZOOMED</span>}
                </div>
                
                <div className="btn-stats">
                   <span className="area-stat" style={{color: getClassColor(item.class)}}>
                     <AnimatedCounter end={item.area_ha} suffix=" ha" />
                   </span>
                   <span className="count-stat">
                     <AnimatedCounter end={item.feature_count} suffix=" units" />
                   </span>
                </div>

                {/* Mini Progress Bar */}
                <div className="mini-progress">
                  <div
                    className="mini-fill"
                    style={{
                      width: `${Math.min(100, (item.area_ha / 500000) * 100)}%`,
                      backgroundColor: getClassColor(item.class)
                    }}
                  ></div>
                </div>

                {/* Explanation / Description Logic (Mocked) */}
                {activeClass === item.class && (
                   <div className="class-explanation">
                      High-resolution satellite imagery analysis identifies this as <b>{item.class}</b>. 
                      Changes in this category are critical for environmental impact assessment.
                   </div>
                )}
              </div>
            </button>
          ))
        )}
      </div>

      <style jsx>{`
        .sidebar-container {
          width: 300px;
          height: 100vh;
          background: ${isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)'};
          backdrop-filter: blur(16px);
          border-right: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
          display: flex;
          flex-direction: column;
          z-index: 100;
          box-shadow: 4px 0 20px rgba(0, 0, 0, 0.1);
          color: ${TEXT_MAIN};
          font-family: 'Inter', sans-serif;
        }

        .sidebar-header {
          padding: 20px;
          border-bottom: 4px solid ${IPS_BLUE};
          display: flex;
          align-items: center;
          gap: 12px;
          background: ${isDark ? '#1e293b' : '#fff'};
        }

        .emblem { font-size: 24px; }

        .sidebar-header h2 {
          margin: 0;
          font-size: 18px;
          font-weight: 700;
          letter-spacing: -0.5px;
          color: ${IPS_BLUE};
        }

        .subtitle {
          margin: 2px 0 0 0;
          font-size: 10px;
          letter-spacing: 1.5px;
          font-weight: 600;
          color: ${TEXT_SEC};
        }

        .filter-bar {
           padding: 10px 20px;
           min-height: 40px;
           display: flex;
           align-items: center;
        }

        .reset-btn {
           width: 100%;
           padding: 6px;
           font-size: 10px;
           background: ${IPS_BLUE};
           color: #fff;
           border: none;
           border-radius: 2px;
           cursor: pointer;
           font-weight: 600;
           letter-spacing: 0.5px;
        }

        .stats-list {
          padding: 0 16px 20px 16px;
          overflow-y: auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        /* Class Button Styles */
        .stat-btn {
          display: block;
          width: 100%;
          text-align: left;
           background: ${isDark ? '#1e293b' : '#fff'};
           border: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
           border-left-width: 4px;
           padding: 12px;
           border-radius: 0; /* Sharp corners for clean look */
           cursor: pointer;
           transition: all 0.2s ease;
           position: relative;
           opacity: 0;
           animation: fadeIn 0.4s ease-out forwards;
        }

        .stat-btn:hover {
           transform: translateX(4px);
           box-shadow: 0 4px 12px rgba(0,0,0,0.08);
           background: ${isDark ? '#334155' : '#f8fafc'};
        }

        .stat-btn.active {
           background: ${isDark ? '#1e293b' : '#eff6ff'};
           box-shadow: 0 4px 12px rgba(0,0,0,0.1);
        }

        .btn-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
        .class-name { font-size: 13px; font-weight: 600; color: ${TEXT_MAIN}; text-transform: uppercase; letter-spacing: 0.5px; }
        .zoom-badge { font-size: 9px; background: ${IPS_BLUE}; color: white; padding: 2px 6px; border-radius: 2px; font-weight: 600; }

        .btn-stats { display: flex; justify-content: space-between; align-items: baseline; font-family: 'JetBrains Mono', monospace; margin-bottom: 8px;}
        .area-stat { font-size: 13px; font-weight: 700; }
        .count-stat { font-size: 10px; color: ${TEXT_SEC}; }

        .mini-progress { height: 3px; background: ${isDark ? '#334155' : '#e2e8f0'}; width: 100%; }
        .mini-fill { height: 100%; transition: width 1s ease; }

        .class-explanation {
           margin-top: 10px;
           padding-top: 10px;
           border-top: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
           font-size: 11px;
           line-height: 1.4;
           color: ${TEXT_SEC};
           font-style: italic;
        }

        @keyframes fadeIn {
           to { opacity: 1; transform: translateY(0); }
        }

        .skeleton-line {
           background: ${isDark ? '#334155' : '#e2e8f0'};
           animation: pulse 1.5s infinite;
        }
        @keyframes pulse { 0% {opacity: 0.6;} 50% {opacity: 1;} 100% {opacity: 0.6;} }
      `}</style>
    </div>
  );
};

const getClassColor = (name) => {
  if (!name) return "#888888";
  const str = name.toString().toLowerCase();
  
  const colors = {
    "agricultural land": "#65a30d",      // Olive Green
    "residential": "#dc2626",            // Red
    "commercial": "#dc2626",             
    "public & semi-public": "#7c3aed",   // Violet
    "religious": "#ea580c",              // Burnt Orange
    "recreational": "#0891b2",           // Cyan
    "specific land use": "#78350f",      // Brown
    "public utilities": "#2563eb",       // Blue
    "vacant land": "#d9f99d",            // Lime
    "traffic related": "#1f2937",        // Dark Grey
    "others": "#9ca3af",                 // Gray
    "unknown": "#f3f4f6",                
  };

  const found = Object.keys(colors).find(key => str.includes(key));
  if (found) return colors[found];

  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const c = (hash & 0x00FFFFFF).toString(16).toUpperCase();
  return '#' + "00000".substring(0, 6 - c.length) + c;
};

export default Sidebar;
