export function reportData(metrics, sample) {
  return {
    sample: Boolean(sample),
    dataset: sample ? "Sample analytics (illustrative only)" : "Saved content on this device",
    range: metrics.range,
    generatedAt: new Date().toISOString(),
    method: "Local heuristic analysis; engagement is an estimate, not observed audience engagement.",
    summary: {
      totalGenerations: metrics.total, totalWords: metrics.totalWords,
      wordsToday: metrics.wordsToday, topFormat: metrics.topFormat, productivity: metrics.productivity,
    },
    byType: metrics.byType,
    trend: metrics.trend.map(({time, words, generations}) => ({date: new Date(time).toISOString(), words, generations})),
    quality: metrics.quality,
  };
}

export function reportRows(data) {
  const rows = [["Section","Metric","Value"]];
  const add = (section, metric, value) => rows.push([section, metric, value]);
  add("Report", "Dataset", data.dataset);
  add("Report", "Generated at", data.generatedAt);
  add("Report", "Date range", data.range ? `Last ${data.range.days} days (${data.range.from} to ${data.range.to})` : "All time");
  add("Report", "Method", data.method);
  Object.entries(data.summary).forEach(([key,val])=>add("Summary",key,val));
  Object.entries(data.byType).forEach(([key,val])=>add("Content formats",key,val));
  data.trend.forEach((entry,i)=>{add("Trend",`Session ${i+1} (${entry.date}) words`,entry.words); add("Trend",`Session ${i+1} generations`,entry.generations);});
  if (data.quality) {
    add("Quality","Readability",data.quality.readability);
    add("Quality","Sentiment",data.quality.sentiment);
    add("Quality","Sentiment strength",data.quality.sentiment_score);
    add("Quality","Estimated engagement potential (%)",data.quality.engagement);
    data.quality.keywords.forEach(k=>add("Keywords",k.keyword,k.density + "%"));
    data.quality.suggestions.forEach(s=>add("Suggestions",s.severity,`${s.text} — ${s.reason}`));
  }
  return rows;
}

// Avoid spreadsheet injection from untrusted content labels or report values.
export function csvContent(rows) {
  return rows.map(row => row.map(value => {
    let raw = String(value ?? "");
    if (/^\s*[=+\-@\t\r\n]/.test(raw)) raw = "'" + raw;
    return '"' + raw.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
}

function downloadBlob(value, mime, file) {
  const url = URL.createObjectURL(new Blob([value], {type:mime}));
  const a = document.createElement("a");
  a.href = url; a.download = file;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}

export async function downloadDashboardReport(format, metrics, sample) {
  const data = reportData(metrics, sample);
  const name = sample ? "sample-content-analytics" : "content-analytics";
  if (format === "csv") return downloadBlob(csvContent(reportRows(data)), "text/csv;charset=utf-8", name+".csv");
  if (format === "json") return downloadBlob(JSON.stringify(data,null,2), "application/json", name+".json");
  if (format !== "pdf") throw new Error("Unsupported report format");
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const margin = 15, width = 180;
  const clean = value => String(value ?? "").replace(/[–—]/g,"-").replace(/[^\x20-\x7E]/g,"?");
  let y = 15, section;
  const newPage = () => { doc.addPage(); y = 15; };
  function text(value, x, maxWidth, fontSize = 10) {
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(clean(value), maxWidth);
    doc.text(lines,x,y);
    return lines.length * (fontSize * .3528 + 1.4);
  }
  doc.setFillColor(109,40,217); doc.rect(0,0,210,32,"F");
  doc.setTextColor(255,255,255); doc.setFont("helvetica","bold"); doc.setFontSize(18);
  doc.text("Info Creator | Analytics report",margin,15);
  doc.setFont("helvetica","normal"); doc.setFontSize(10); doc.text(clean(data.dataset),margin,23);
  y = 42;
  for(const row of reportRows(data).slice(1)) {
    const [group,label,value] = row;
    if(group !== section) {
      if(y > 255) newPage();
      section=group;
      doc.setFillColor(243,232,255); doc.roundedRect(margin,y-4,width,8,1.5,1.5,"F");
      doc.setFont("helvetica","bold"); doc.setFontSize(11); doc.setTextColor(109,40,217);
      doc.text(clean(group),margin+2,y+1); y+=11;
    }
    doc.setFont("helvetica","normal"); doc.setFontSize(10);
    const labelLines=doc.splitTextToSize(clean(label),64), valueLines=doc.splitTextToSize(clean(value),104);
    const height=Math.max(labelLines.length,valueLines.length)*5+3;
    if(y+height>280) {newPage();doc.setFont("helvetica","bold");doc.text(clean(section)+" (continued)",margin,y);y+=8;}
    doc.setFont("helvetica","bold"); doc.setTextColor(55,65,81); text(label,margin,64);
    doc.setFont("helvetica","normal"); doc.setTextColor(31,41,55); text(value,87,104);
    y+=height;
  }
  const count=doc.getNumberOfPages();
  for(let page=1;page<=count;page++){doc.setPage(page);doc.setTextColor(100);doc.setFontSize(9);doc.text(`Page ${page} of ${count}`,195,289,{align:"right"});}
  doc.save(name+".pdf");
}
