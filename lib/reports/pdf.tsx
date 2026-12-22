import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatInTz } from "@/lib/format";
import { formatCell, type Report, type ReportColumn } from "./types";

const NAVY = "#1B2440";
const CARD = "#243056";
const YELLOW = "#FFD43B";
const MUTED = "#5B6488";

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 40, paddingHorizontal: 28, fontSize: 7.5, fontFamily: "Helvetica", color: NAVY },
  header: { backgroundColor: NAVY, borderRadius: 12, padding: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  logo: { fontSize: 16, fontFamily: "Helvetica-Bold", color: "#FFFFFF" },
  logoApp: { color: YELLOW },
  headRight: { alignItems: "flex-end", maxWidth: "70%" },
  title: { fontSize: 12, fontFamily: "Helvetica-Bold", color: "#FFFFFF" },
  subtitle: { fontSize: 7.5, color: "#B8C0E0", marginTop: 2, textAlign: "right" },
  thead: { flexDirection: "row", backgroundColor: CARD, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  th: { color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 7, paddingVertical: 5, paddingHorizontal: 4 },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#DDE1F0" },
  trAlt: { backgroundColor: "#F6F7FC" },
  td: { paddingVertical: 3.5, paddingHorizontal: 4 },
  total: { flexDirection: "row", backgroundColor: YELLOW },
  bold: { fontFamily: "Helvetica-Bold" },
  note: { marginTop: 6, color: MUTED, fontSize: 7 },
  foot: { position: "absolute", bottom: 18, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 6.5, color: MUTED },
});

/** Ancho relativo de cada columna: el texto largo (empleado, producto) ocupa más. */
function weight(c: ReportColumn): number {
  if (c.key === "employee" || c.key === "item") return 3;
  if (c.key === "period") return 2.4;
  if (c.kind === "text") return c.key === "code" || c.key === "time" ? 1.1 : 1.8;
  return 1.3;
}

function ReportDocument({ report }: { report: Report }) {
  const total = report.columns.reduce((a, c) => a + weight(c), 0);
  const width = (c: ReportColumn) => `${(weight(c) / total) * 100}%`;
  const align = (c: ReportColumn) => (c.kind === "text" ? "left" : "right") as "left" | "right";
  const landscape = report.columns.length > 7;
  return (
    <Document title={`${report.title} · PonchApp`} author="PonchApp">
      <Page size="LETTER" orientation={landscape ? "landscape" : "portrait"} style={s.page}>
        <View style={s.header} fixed>
          <Text style={s.logo}>
            Ponch<Text style={s.logoApp}>App</Text>
          </Text>
          <View style={s.headRight}>
            <Text style={s.title}>{report.title}</Text>
            <Text style={s.subtitle}>{report.subtitle}</Text>
          </View>
        </View>

        <View style={s.thead} fixed>
          {report.columns.map((c) => (
            <Text key={c.key} style={[s.th, { width: width(c), textAlign: align(c) }]}>
              {c.label}
            </Text>
          ))}
        </View>
        {report.rows.map((r, i) => (
          <View key={i} style={i % 2 ? [s.tr, s.trAlt] : s.tr} wrap={false}>
            {report.columns.map((c) => (
              <Text key={c.key} style={[s.td, { width: width(c), textAlign: align(c) }]}>
                {formatCell(c.kind, r[c.key] ?? null)}
              </Text>
            ))}
          </View>
        ))}
        {report.rows.length === 0 && <Text style={[s.td, { color: MUTED }]}>No hay datos para este período.</Text>}
        {report.totals && (
          <View style={s.total} wrap={false}>
            {report.columns.map((c) => (
              <Text key={c.key} style={[s.td, s.bold, { width: width(c), textAlign: align(c) }]}>
                {report.totals![c.key] === undefined ? "" : formatCell(c.kind, report.totals![c.key])}
              </Text>
            ))}
          </View>
        )}
        {report.truncated && <Text style={s.note}>El reporte se recortó a las primeras filas. Usa un período más corto o descarga el Excel.</Text>}

        <View style={s.foot} fixed>
          <Text>Generado por PonchApp · {formatInTz(report.generatedAt, "d MMM yyyy, h:mm a")} · Horas en formato horas:minutos · Montos en DOP</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function reportToPdf(report: Report): Promise<Buffer> {
  return renderToBuffer(<ReportDocument report={report} />);
}
