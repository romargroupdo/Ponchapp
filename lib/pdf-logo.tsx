import { Path, Svg, Text, View } from "@react-pdf/renderer";
import { LOGO_CHECK, LOGO_FRAME, LOGO_VIEWBOX } from "@/lib/brand";

/** Logo para los PDF, sobre el encabezado azul marino. */
export function PdfLogo({ size }: { size: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Svg viewBox={LOGO_VIEWBOX} style={{ width: size * 1.15, height: size * 1.15, marginRight: size * 0.4 }}>
        <Path d={LOGO_FRAME} stroke="#FFFFFF" strokeWidth={6} fill="none" />
        <Path d={LOGO_CHECK} stroke="#FFD43B" strokeWidth={7.5} fill="none" />
      </Svg>
      <Text style={{ fontSize: size, fontFamily: "Helvetica-Bold", color: "#FFFFFF" }}>
        Ponch<Text style={{ fontFamily: "Helvetica" }}>App</Text>
      </Text>
    </View>
  );
}
