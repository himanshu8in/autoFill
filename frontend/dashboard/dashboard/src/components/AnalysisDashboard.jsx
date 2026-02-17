import React from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, CartesianGrid
} from 'recharts';

import { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, AlignmentType } from "docx";
import html2canvas from "html2canvas";

const AnalysisDashboard = ({ data, onClose, theme }) => {
  if (!data) return null;

  const { feature2016, feature2024, lat, lng, address } = data;
  const isDark = theme === 'dark';

  // --- Helper Functions ---
  const getProps = (feat) => feat?.features?.[0]?.properties || {};
  const props16 = getProps(feature2016);
  const props24 = getProps(feature2024);

  const getClass = (p) => p.class || p.CLASS || p.Class || p.LULC_TYPE || "Unknown";
  const getArea = (p) => {
    const key = Object.keys(p).find(k => k.toLowerCase().includes("area"));
    return key ? (typeof p[key] === 'number' ? p[key] : parseFloat(p[key])) : 0;
  };

  const class16 = getClass(props16);
  const class24 = getClass(props24);
  const area16 = getArea(props16);
  const area24 = getArea(props24);

  const change = area24 - area16;
  const percentChange = area16 > 0 ? ((change / area16) * 100).toFixed(1) : 0;
  
  // --- Severity Logic ---
  const sensitiveClasses = ['forest', 'water', 'agriculture', 'wetland'];
  const isSensitive = sensitiveClasses.some(c => class16.toLowerCase().includes(c) || class24.toLowerCase().includes(c));
  const magnitude = Math.abs(parseFloat(percentChange));
  
  let severityLevel = 'normal'; 
  if (isSensitive && magnitude > 15) severityLevel = 'critical';
  else if (isSensitive && magnitude > 5) severityLevel = 'warning';
  else if (magnitude > 20) severityLevel = 'warning';

  const IPS_BLUE = "#1e3a8a"; 
  const IPS_GOLD = "#b45309"; // Emblem Gold
  const IPS_BG = isDark ? "#0f172a" : "#f8fafc";
  const TEXT_MAIN = isDark ? "#e2e8f0" : "#1e293b";
  const TEXT_SEC = isDark ? "#94a3b8" : "#64748b";

  // --- Recommendations Logic ---
  const getRecommendations = () => {
    const recs = [];
    const lowerClass16 = class16.toLowerCase();
    const lowerClass24 = class24.toLowerCase();

    if (lowerClass16.includes('forest') && !lowerClass24.includes('forest')) {
      recs.push({ type: 'critical', msg: "Immediate investigation into deforestation required under Forest Conservation Act." });
      recs.push({ type: 'action', msg: "Initiate satellite monitoring for surrounding canopy integrity." });
    }
    if (lowerClass24.includes('urban') || lowerClass24.includes('built')) {
      recs.push({ type: 'notice', msg: "Verify land conversion permits and potential zoning violations." });
    }
    if (lowerClass16.includes('water') && !lowerClass24.includes('water')) {
      recs.push({ type: 'critical', msg: "Critical water body encroachment detected. Alert District Magistrate." });
    }
    if (recs.length === 0) {
      recs.push({ type: 'info', msg: "No critical administrative actions flagged for this transition." });
    }
    return recs;
  };

  const recommendations = getRecommendations();

  // --- Insights Logic ---
  const getInsights = () => {
    if (class16 === class24) {
      if (Math.abs(change) < 0.1) return "No significant land use change detected over the 8-year period.";
      return `Land use class remained ${class16}, but area ${change > 0 ? "increased" : "decreased"} by ${Math.abs(change).toFixed(2)} ha.`;
    }
    return `Major transition observed from ${class16} (2016) to ${class24} (2024), shifting ${Math.abs(change).toFixed(2)} ha of land.`;
  };

  // --- DOCX Download Logic ---
  const handleDownload = async () => {
    try {
        // 1. Capture Chart
        const chartElement = document.querySelector('.chart-wrapper');
        let imageBlob = null;
        let imageWidth = 500;
        let imageHeight = 300;

        if (chartElement) {
            const canvas = await html2canvas(chartElement, {
                backgroundColor: isDark ? '#1e293b' : '#fff',
                scale: 2 // High Resolution
            });
            const dataUrl = canvas.toDataURL("image/png");
            // Convert data URL to Blob/Buffer for docx
            const res = await fetch(dataUrl);
            imageBlob = await res.arrayBuffer();
        }

        // 2. Generate Document
        const doc = new Document({
            sections: [{
                properties: {},
                children: [
                    // Header
                    new Paragraph({
                        text: "LULC OFFICIAL ANALYSIS REPORT",
                        heading: HeadingLevel.HEADING_1,
                        alignment: AlignmentType.CENTER,
                        spacing: { after: 300 }
                    }),
                    new Paragraph({
                        children: [
                            new TextRun({ text: `Date: ${new Date().toLocaleDateString()}`, bold: true, break: 1 }),
                            new TextRun({ text: `Location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`, break: 1 }),
                            new TextRun({ text: `Address: ${address || "Unknown"}`, break: 1 }),
                        ],
                        spacing: { after: 300 }
                    }),

                    // Key Insight
                    new Paragraph({
                        text: "KEY INSIGHT",
                        heading: HeadingLevel.HEADING_2,
                        spacing: { after: 100 }
                    }),
                    new Paragraph({
                        text: getInsights(),
                        spacing: { after: 300 }
                    }),

                // Chart Image
                ...(imageBlob ? [
                    new Paragraph({
                        children: [
                            new ImageRun({
                                data: imageBlob,
                                transformation: { width: imageWidth, height: imageHeight },
                                type: "png" // Explicitly specify type
                            })
                        ],
                        alignment: AlignmentType.CENTER,
                        spacing: { after: 300 }
                    })
                ] : [
                    new Paragraph({ text: "[Chart could not be generated]", font: { italics: true } })
                ]),

                // Statistics
                new Paragraph({
                    text: "STATISTICS",
                    heading: HeadingLevel.HEADING_2,
                    spacing: { after: 100 }
                }),
                    new Paragraph({
                        children: [
                            new TextRun({ text: `2016 Class: ${class16} (${area16.toFixed(2)} ha)`, break: 1 }),
                            new TextRun({ text: `2024 Class: ${class24} (${area24.toFixed(2)} ha)`, break: 1 }),
                            new TextRun({ text: `Net Change: ${change > 0 ? '+' : ''}${change.toFixed(2)} ha (${percentChange}%)`, break: 1 }),
                            new TextRun({ text: `Severity: ${severityLevel.toUpperCase()}`, bold: true, break: 1 }),
                        ],
                        spacing: { after: 300 }
                    }),

                    // Recommendations
                    new Paragraph({
                        text: "RECOMMENDATIONS",
                        heading: HeadingLevel.HEADING_2,
                        spacing: { after: 100 }
                    }),
                    ...recommendations.map(r => new Paragraph({
                        children: [
                            new TextRun({ text: `[${r.type.toUpperCase()}] `, bold: true, color: "1e3a8a" }),
                            new TextRun({ text: r.msg })
                        ],
                        bullet: { level: 0 }
                    })),
                    
                    // Footer
                    new Paragraph({
                         text: "Generated by LULC Dashboard - Official Record",
                         alignment: AlignmentType.CENTER,
                         spacing: { before: 500 },
                         style: "Heading3" // or some subtle style if configured
                    })
                ]
            }]
        });

        // 3. Save
        const blob = await Packer.toBlob(doc);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `LULC_Report_${new Date().toISOString().slice(0,10)}.docx`;
        a.click();
        URL.revokeObjectURL(url);
    } catch (e) {
        console.error("Report generation failed:", e);
        alert("Failed to generate report. Please try again.");
    }
  };

  // --- Chart Data ---
   const getClassYearColor = (cls, year) => {
    // simplified palette for IPS look
    if (year === 2016) return isDark ? "#475569" : "#94a3b8"; // Slate for past
    return IPS_BLUE; // Navy for current/pro
  };

  const barData = [
    { name: '2016', area: area16, fill: getClassYearColor(class16, 2016) },
    { name: '2024', area: area24, fill: getClassYearColor(class24, 2024) },
  ];

  return (
    <div className="analysis-dashboard animate-slide-up">
      {/* Header - IPS / Official Header Style */}
      <div className="dashboard-header">
        <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
           <div className="emblem-placeholder">🏛️</div>
           <div className="header-title">
             <h3>LULC OFFICIAL REPORT</h3>
             <div>COORD: {lat.toFixed(5)}, {lng.toFixed(5)} | {address ? address.split(',')[0].toUpperCase() : 'UNKNOWN LOC'}</div>
           </div>
        </div>
        <div style={{display: 'flex', gap: 8}}>
            <button onClick={handleDownload} className="download-btn">DOWNLOAD ANALYSIS</button>
            <button onClick={onClose} className="close-btn">CLOSE REPORT</button>
        </div>
      </div>

      <div className="dashboard-content">
        
        {/* Left Column: Stats & Recommendations */}
        <div className="col-left">
           
           {/* Key Insights Card */}
           <div className="insight-card">
              <div className="card-label">KEY INSIGHT</div>
              <p>{getInsights()}</p>
           </div>

           {/* KPI Grid */}
           <div className="kpi-grid">
              <div className="kpi-box">
                 <span className="kpi-label">2016 Baseline</span>
                 <span className="kpi-val">{area16.toFixed(2)} <small>ha</small></span>
                 <span className="kpi-class">{class16}</span>
              </div>
              <div className="kpi-arrow">➔</div>
              <div className="kpi-box main">
                 <span className="kpi-label">2024 Status</span>
                 <span className="kpi-val">{area24.toFixed(2)} <small>ha</small></span>
                 <span className="kpi-class">{class24}</span>
              </div>
           </div>

            {/* Severity Stat */}
            <div className={`severity-box ${severityLevel}`}>
               <div className="sev-label">IMPACT SEVERITY</div>
               <div className="sev-val">
                  {severityLevel === 'critical' && '🔴 CRITICAL'}
                  {severityLevel === 'warning' && '🟠 WARNING'}
                  {severityLevel === 'normal' && '🟢 STABLE'}
               </div>
               <div className="sev-detail">
                  {change > 0 ? '+' : ''}{change.toFixed(2)} ha ({percentChange}%)
               </div>
            </div>

            {/* Admin Recommendations */}
            <div className="admin-section">
               <h4>ADMINISTRATIVE RECOMMENDATIONS</h4>
               <ul className="rec-list">
                 {recommendations.map((rec, i) => (
                   <li key={i} className={`rec-item ${rec.type}`}>
                      {rec.type === 'critical' && '⚠️ '}
                      {rec.type === 'notice' && '📝 '}
                      {rec.type === 'action' && '🔨 '}
                      {rec.type === 'info' && 'ℹ️ '}
                      {rec.msg}
                   </li>
                 ))}
               </ul>
            </div>
        </div>

        {/* Right Column: Charts & Details */}
        <div className="col-right">
           <div className="chart-wrapper">
              <h4>AREA COMPARISON GRAPH</h4>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={barData} margin={{top: 10, right: 30, left: 0, bottom: 0}} barCategoryGap={20}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? "#334155" : "#e2e8f0"} />
                  <XAxis dataKey="name" stroke={TEXT_SEC} fontSize={10} tickLine={false} axisLine={false}/>
                  <YAxis stroke={TEXT_SEC} fontSize={10} tickLine={false} axisLine={false}/>
                  <Tooltip 
                    cursor={{fill: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}}
                    contentStyle={{
                        background: isDark ? '#1e293b' : '#fff', 
                        border: `1px solid ${IPS_BLUE}`,
                        borderRadius: 0, 
                        boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                    }}
                    labelStyle={{color: TEXT_MAIN, fontWeight: 'bold'}}
                  />
                  <Bar dataKey="area" barSize={30} radius={[2, 2, 0, 0]}>
                    <Cell fill={isDark ? "#64748b" : "#94a3b8"} />
                    <Cell fill={IPS_BLUE} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
           </div>
           
           <div className="details-wrapper">
              <h4>OFFICIAL RECORD ATTRIBUTES</h4>
              <div className="attr-scroll">
                <InteractiveProps props={props24} isDark={isDark} />
              </div>
           </div>
        </div>

      </div>

      <style jsx>{`
        .analysis-dashboard {
          height: 100%;
          width: 100%;
          background: ${IPS_BG};
          color: ${TEXT_MAIN};
          font-family: 'Inter', sans-serif;
          display: flex;
          flex-direction: column;
          border-top: 4px solid ${IPS_BLUE}; /* Official top bar */
        }

        .dashboard-header {
          padding: 16px 24px;
          background: ${isDark ? '#1e293b' : '#fff'};
          border-bottom: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
          display: flex;
          justify-content: space-between;
          align-items: center;
          box-shadow: 0 2px 4px rgba(0,0,0,0.05);
        }

        .emblem-placeholder {
           font-size: 24px;
        }

        .header-title h3 {
           margin: 0;
           font-family: 'Playfair Display', serif; /* Serif for official look */
           font-size: 16px;
           letter-spacing: 0.5px;
           color: ${IPS_BLUE};
        }
        .header-title div {
           font-size: 10px;
           font-weight: 600;
           color: ${TEXT_SEC};
           letter-spacing: 1px;
        }

        .close-btn {
           background: transparent;
           border: 1px solid ${IPS_BLUE};
           color: ${IPS_BLUE};
           font-size: 10px;
           font-weight: 700;
           padding: 6px 12px;
           cursor: pointer;
           letter-spacing: 0.5px;
        }

        .download-btn {
           background: ${IPS_BLUE};
           color: #fff;
           border: none;
           font-size: 10px;
           font-weight: 700;
           padding: 6px 12px;
           cursor: pointer;
           letter-spacing: 0.5px;
        }

        .dashboard-content {
           flex: 1;
           display: flex;
           padding: 24px;
           gap: 24px;
           overflow: hidden;
        }

        .col-left { flex: 0 0 320px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }
        .col-right { flex: 1; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }

        /* Card Styles */
        .insight-card {
           background: ${isDark ? '#1e293b' : '#eff6ff'};
           padding: 16px;
           border-left: 3px solid ${IPS_BLUE};
        }
        .card-label { font-size: 10px; font-weight: 700; color: ${IPS_BLUE}; letter-spacing: 0.5px; margin-bottom: 4px; }
        .insight-card p { margin: 0; font-size: 13px; line-height: 1.5; font-weight: 500; }

        .kpi-grid { display: flex; align-items: center; gap: 8; }
        .kpi-box { flex: 1; padding: 12px; background: ${isDark ? '#1e293b' : '#fff'}; border: 1px solid ${isDark ? '#334155' : '#e2e8f0'}; text-align: center; }
        .kpi-box.main { border-color: ${IPS_BLUE}; background: ${isDark ? '#1e293b' : '#f0f9ff'}; }
        
        .kpi-label { display: block; font-size: 10px; color: ${TEXT_SEC}; text-transform: uppercase; }
        .kpi-val { display: block; font-size: 18px; font-weight: 700; color: ${TEXT_MAIN}; margin: 4px 0; }
        .kpi-val small { font-size: 10px; color: ${TEXT_SEC}; font-weight: 400; }
        .kpi-class { font-size: 11px; font-weight: 600; color: ${IPS_BLUE}; }
        .kpi-arrow { color: ${TEXT_SEC}; font-size: 14px; }

        .severity-box {
           padding: 12px;
           border: 1px solid transparent;
           text-align: center;
        }
        .severity-box.normal { background: ${isDark ? 'rgba(34, 197, 94, 0.1)' : '#f0fdf4'}; color: #15803d; }
        .severity-box.warning { background: ${isDark ? 'rgba(234, 179, 8, 0.1)' : '#fefce8'}; color: #a16207; }
        .severity-box.critical { background: ${isDark ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2'}; color: #b91c1c; border-color: #f87171; }
        
        .sev-label { font-size: 9px; letter-spacing: 1px; font-weight: 700; opacity: 0.8; }
        .sev-val { font-size: 14px; font-weight: 700; margin: 4px 0; }
        .sev-detail { font-size: 11px; opacity: 0.9; }

        .admin-section { margin-top: 8px; }
        .admin-section h4 { font-size: 11px; color: ${TEXT_SEC}; border-bottom: 2px solid ${IPS_GOLD}; padding-bottom: 4px; margin-bottom: 8px; }
        .rec-list { list-style: none; padding: 0; margin: 0; }
        .rec-item { font-size: 12px; margin-bottom: 8px; padding: 8px; background: ${isDark ? '#1e293b' : '#fff'}; border-left: 2px solid #ccc; line-height: 1.4; }
        .rec-item.critical { border-left-color: #ef4444; background: ${isDark ? '#451a1a' : '#fef2f2'}; }
        .rec-item.action { border-left-color: ${IPS_BLUE}; }

        .chart-wrapper, .details-wrapper {
           background: ${isDark ? '#1e293b' : '#fff'};
           padding: 16px;
           border: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
        }
        .chart-wrapper h4, .details-wrapper h4 { margin: 0 0 16px 0; font-size: 11px; font-weight: 700; color: ${TEXT_SEC}; letter-spacing: 0.5px; }

        .attr-scroll { max-height: 250px; overflow-y: auto; }

        @keyframes slideUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .animate-slide-up { animation: slideUp 0.3s ease-out forwards; }
      `}</style>
    </div>
  );
};

const InteractiveProps = ({ props, isDark }) => {
  if (!props || Object.keys(props).length === 0) return <div style={{fontSize: 12, opacity: 0.5, fontStyle: 'italic'}}>No Records Found</div>;
  
  // Clean IPS Key-Value Table
  return (
    <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '11px'}}>
       <tbody>
          {Object.entries(props).map(([k, v]) => {
             if(['geom','the_geom','bbox'].includes(k.toLowerCase())) return null;
             return (
               <tr key={k} style={{borderBottom: isDark ? '1px solid #334155' : '1px solid #f1f5f9'}}>
                 <td style={{padding: '8px 0', width: '40%', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 500, textTransform: 'uppercase'}}>{k.replace(/_/g, ' ')}</td>
                 <td style={{padding: '8px 48px 8px 0', color: isDark ? '#e2e8f0' : '#1e293b', fontFamily: 'monospace', textAlign: 'right'}}>{v}</td>
               </tr>
             );
          })}
       </tbody>
    </table>
  );
};

export default AnalysisDashboard;
