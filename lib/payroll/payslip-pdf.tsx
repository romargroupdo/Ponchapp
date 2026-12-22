import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatCedula, formatDate, formatMoney } from "@/lib/format";
import type { Slip, SlipBatch } from "./slips";

/** Colores de la identidad visual (versión para imprimir: fondo blanco, encabezado azul marino). */
const NAVY = "#1B2440";
const CARD = "#243056";
const YELLOW = "#FFD43B";
const MUTED = "#5B6488";

const s = StyleSheet.create({
  page: { padding: 32, fontSize: 9.5, fontFamily: "Helvetica", color: NAVY },
  header: { backgroundColor: NAVY, borderRadius: 14, padding: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { fontSize: 20, fontFamily: "Helvetica-Bold", color: "#FFFFFF" },
  logoApp: { color: YELLOW },
  headRight: { alignItems: "flex-end" },
  headLabel: { fontSize: 7, color: "#A5B4FC", letterSpacing: 1.2 },
  headValue: { fontSize: 11, fontFamily: "Helvetica-Bold", color: "#FFFFFF", marginTop: 2 },
  pill: { backgroundColor: YELLOW, color: NAVY, fontFamily: "Helvetica-Bold", fontSize: 8, paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginTop: 14, borderWidth: 1, borderColor: "#DDE1F0", borderRadius: 10, padding: 10 },
  cell: { width: "33.33%", paddingVertical: 4 },
  label: { fontSize: 7, color: MUTED, letterSpacing: 1, textTransform: "uppercase" },
  value: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 1 },
  cols: { flexDirection: "row", gap: 14, marginTop: 14 },
  col: { flex: 1 },
  colTitle: { fontSize: 8, fontFamily: "Helvetica-Bold", color: "#FFFFFF", backgroundColor: CARD, paddingVertical: 5, paddingHorizontal: 8, borderTopLeftRadius: 8, borderTopRightRadius: 8, letterSpacing: 1 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: "#DDE1F0" },
  rowDesc: { flex: 1, paddingRight: 6 },
  rowSub: { fontSize: 7.5, color: MUTED, marginTop: 1 },
  amount: { fontFamily: "Helvetica-Bold" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 8, backgroundColor: "#F1F3FA" },
  net: { marginTop: 14, backgroundColor: YELLOW, borderRadius: 12, padding: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  netLabel: { fontSize: 10, fontFamily: "Helvetica-Bold", letterSpacing: 1.2 },
  netValue: { fontSize: 20, fontFamily: "Helvetica-Bold" },
  foot: { position: "absolute", bottom: 24, left: 32, right: 32, fontSize: 7, color: MUTED, textAlign: "center" },
});

const STATUS: Record<string, string> = { draft: "BORRADOR", review: "EN REVISIÓN", approved: "APROBADA", paid: "PAGADA", voided: "ANULADA" };
const PAY: Record<string, string> = { hourly: "Por hora", piece: "A destajo", mixed: "Mixto" };
const h = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });

function SlipPage({ batch, slip }: { batch: SlipBatch; slip: Slip }) {
  const { company, run } = batch;
  const e = slip.employee;
  const totalHours = slip.hours.regular + slip.hours.ot1 + slip.hours.ot2 + slip.hours.holiday + slip.hours.restDay;
  const column = (kind: "income" | "deduction") => {
    const rows = slip.lines.filter((l) => l.kind === kind);
    const total = kind === "income" ? slip.gross : slip.totalDeductions;
    return (
      <View style={s.col}>
        <Text style={s.colTitle}>{kind === "income" ? "INGRESOS" : "DESCUENTOS"}</Text>
        {rows.length === 0 && (
          <View style={s.row}>
            <Text style={{ color: MUTED }}>Sin {kind === "income" ? "ingresos" : "descuentos"}</Text>
          </View>
        )}
        {rows.map((l, i) => (
          <View key={i} style={s.row} wrap={false}>
            <View style={s.rowDesc}>
              <Text>{l.description}</Text>
              {l.quantity !== null && l.rate !== null && (
                <Text style={s.rowSub}>
                  {h(l.quantity)} h × {formatMoney(l.rate)}
                </Text>
              )}
            </View>
            <Text style={s.amount}>{formatMoney(l.amount)}</Text>
          </View>
        ))}
        <View style={s.totalRow}>
          <Text style={s.amount}>{kind === "income" ? "Total bruto" : "Total descuentos"}</Text>
          <Text style={s.amount}>{formatMoney(total)}</Text>
        </View>
      </View>
    );
  };

  return (
    <Page size="LETTER" style={s.page}>
      <View style={s.header}>
        <View>
          <Text style={s.logo}>
            Ponch<Text style={s.logoApp}>App</Text>
          </Text>
          <Text style={{ color: "#B8C0E0", fontSize: 9, marginTop: 4 }}>
            {company.name}
            {company.rnc ? ` · RNC ${company.rnc}` : ""}
          </Text>
        </View>
        <View style={s.headRight}>
          <Text style={s.headLabel}>VOLANTE DE PAGO</Text>
          <Text style={s.headValue}>
            {formatDate(run.periodStart)} – {formatDate(run.periodEnd)}
          </Text>
          <Text style={s.pill}>{STATUS[run.status] ?? run.status}</Text>
        </View>
      </View>

      <View style={s.grid}>
        {[
          ["Empleado", e.name],
          ["Código", e.code],
          ["Cédula", formatCedula(e.cedula)],
          ["Puesto", e.position ?? "—"],
          ["Sucursal", e.branch ?? "—"],
          ["Tipo de pago", PAY[slip.payType]],
          ["Horas trabajadas", slip.payType === "piece" ? "—" : h(totalHours)],
          ["Fecha de pago", run.payDate ? formatDate(run.payDate) : "—"],
          ["Cuenta", e.bank && e.account_last4 ? `${e.bank} ···${e.account_last4}` : "Efectivo o cheque"],
        ].map(([label, value]) => (
          <View key={label} style={s.cell}>
            <Text style={s.label}>{label}</Text>
            <Text style={s.value}>{value}</Text>
          </View>
        ))}
      </View>

      <View style={s.cols}>
        {column("income")}
        {column("deduction")}
      </View>

      <View style={s.net} wrap={false}>
        <Text style={s.netLabel}>NETO A PAGAR</Text>
        <Text style={s.netValue}>{formatMoney(slip.net)}</Text>
      </View>

      <Text style={s.foot} fixed>
        Montos en pesos dominicanos (DOP). Documento generado por PonchApp · nómina {run.id.slice(0, 8)}
        {run.status === "voided" ? " · ESTA NÓMINA FUE ANULADA" : ""}
      </Text>
    </Page>
  );
}

export async function renderPayslips(batch: SlipBatch): Promise<Buffer> {
  return renderToBuffer(
    <Document title={`Volantes ${batch.run.periodStart} a ${batch.run.periodEnd}`} author={batch.company.name} creator="PonchApp" language="es-DO">
      {batch.slips.map((slip) => (
        <SlipPage key={slip.itemId} batch={batch} slip={slip} />
      ))}
    </Document>,
  );
}

export function slipFileName(batch: SlipBatch, one?: Slip) {
  const base = `volante-${batch.run.periodStart}_${batch.run.periodEnd}`;
  return one ? `${base}-${one.employee.code}.pdf` : `${base}.pdf`;
}
