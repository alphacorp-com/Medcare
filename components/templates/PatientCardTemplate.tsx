import React from 'react';
import { Page, Text, View, Document, StyleSheet, Image, Svg, Rect } from '@react-pdf/renderer';
import { qrMatrix } from '@/lib/patients/card-qr';
import type { PdfFacility, PdfLabels, PdfSettings } from './types';

// The patient card (docs/adr/0015): one page the size of a bank card (ISO ID-1, 85.6 × 54 mm),
// to print, cut and hand to the patient. The QR code holds the patient number only
// (lib/patients/card.ts).

export interface PatientCardData {
  fullName: string;
  ipp: string;
  birthDate: string;
  gender: string;
  // Text of the QR code, from cardPayload().
  qrText: string;
}

interface PatientCardTemplateProps {
  data: PatientCardData;
  facility: PdfFacility;
  settings: PdfSettings;
  labels: PdfLabels;
}

export const MM = 72 / 25.4;
// ISO ID-1, the size of a bank card. Shared with the staff card.
export const CARD = { width: 85.6 * MM, height: 54 * MM };
const QR_SIDE = 30 * MM;
// Four modules of white around the code: without this quiet zone, readers fail.
const QUIET_ZONE = 4;

const styles = StyleSheet.create({
  page: { padding: 9, fontFamily: 'Helvetica', color: '#0f172a', backgroundColor: '#ffffff' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, borderBottomWidth: 0.75, borderBottomColor: '#cbd5e1', paddingBottom: 4, marginBottom: 6 },
  facility: { fontSize: 8, fontFamily: 'Helvetica-Bold', flex: 1 },
  title: { fontSize: 6, color: '#475569', textTransform: 'uppercase' },
  body: { flexDirection: 'row', gap: 8, flex: 1 },
  identity: { flex: 1, justifyContent: 'center' },
  name: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginBottom: 5 },
  label: { fontSize: 5.5, color: '#64748b', textTransform: 'uppercase' },
  value: { fontSize: 8, marginBottom: 3 },
  ipp: { fontSize: 10, fontFamily: 'Courier-Bold', marginBottom: 3 },
  footer: { fontSize: 5, color: '#64748b', marginTop: 3 },
});

export function QrCode({ text, side: printed = QR_SIDE }: { text: string; side?: number }) {
  const { size, runs } = qrMatrix(text);
  const side = size + QUIET_ZONE * 2;
  return (
    <Svg width={printed} height={printed} viewBox={`0 0 ${side} ${side}`}>
      <Rect x={0} y={0} width={side} height={side} fill="#ffffff" />
      {runs.map((run) => (
        <Rect key={`${run.row}-${run.column}`} x={run.column + QUIET_ZONE} y={run.row + QUIET_ZONE} width={run.length} height={1} fill="#000000" />
      ))}
    </Svg>
  );
}

export const PatientCardTemplate = ({ data, facility, settings, labels }: PatientCardTemplateProps) => (
  <Document title={`${labels.patient_card} ${data.ipp}`}>
    <Page size={[CARD.width, CARD.height]} style={styles.page}>
      <View style={styles.header}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image has no alt */}
        {settings.showLogo && facility.logoUrl ? <Image src={facility.logoUrl} style={{ width: 14, height: 14 }} /> : null}
        <Text style={styles.facility}>{facility.name}</Text>
        <Text style={styles.title}>{labels.patient_card}</Text>
      </View>
      <View style={styles.body}>
        <View style={styles.identity}>
          {/* A name is never cut with a hyphen: it wraps between words. */}
          <Text style={styles.name} hyphenationCallback={(word) => [word]}>{data.fullName}</Text>
          <Text style={styles.label}>{labels.card_ipp}</Text>
          <Text style={styles.ipp}>{data.ipp}</Text>
          <Text style={styles.label}>{labels.card_birth_date}</Text>
          <Text style={styles.value}>{data.birthDate} · {data.gender}</Text>
        </View>
        <QrCode text={data.qrText} />
      </View>
      <Text style={styles.footer}>{labels.card_footer}</Text>
    </Page>
  </Document>
);
