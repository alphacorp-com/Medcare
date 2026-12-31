import React from 'react';
import { Page, Text, View, Document, StyleSheet, Image } from '@react-pdf/renderer';
import { CARD, MM, QrCode } from './PatientCardTemplate';
import type { PdfFacility, PdfLabels, PdfSettings } from './types';

// The staff card (docs/adr/0023): the size of a bank card, like the patient card, with the
// person's photo. The QR code holds the identifier of their line in the staff register and
// nothing else (lib/hr/staff-card.ts).

export interface StaffCardData {
  fullName: string;
  // Position of the contract in force, or the professional category.
  role: string;
  department: string | null;
  matricule: string | null;
  // Text of the QR code, from staffCardPayload().
  qrText: string;
  // The identity photo as a data URL, or null: the card is then printed without it.
  photo: string | null;
}

interface StaffCardTemplateProps {
  data: StaffCardData;
  facility: PdfFacility;
  settings: PdfSettings;
  labels: PdfLabels;
}

const PHOTO = { width: 18 * MM, height: 24 * MM };
const QR_SIDE = 24 * MM;

const styles = StyleSheet.create({
  page: { padding: 9, fontFamily: 'Helvetica', color: '#0f172a', backgroundColor: '#ffffff' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, borderBottomWidth: 0.75, borderBottomColor: '#cbd5e1', paddingBottom: 4, marginBottom: 6 },
  facility: { fontSize: 8, fontFamily: 'Helvetica-Bold', flex: 1 },
  title: { fontSize: 6, color: '#475569', textTransform: 'uppercase' },
  body: { flexDirection: 'row', gap: 7, flex: 1, alignItems: 'center' },
  photo: { width: PHOTO.width, height: PHOTO.height, borderRadius: 2, objectFit: 'cover' },
  noPhoto: { width: PHOTO.width, height: PHOTO.height, borderRadius: 2, borderWidth: 0.75, borderColor: '#cbd5e1', borderStyle: 'dashed' },
  identity: { flex: 1, justifyContent: 'center' },
  name: { fontSize: 10, fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  role: { fontSize: 7.5, marginBottom: 1.5 },
  department: { fontSize: 7, color: '#475569', marginBottom: 3 },
  label: { fontSize: 5.5, color: '#64748b', textTransform: 'uppercase' },
  matricule: { fontSize: 8.5, fontFamily: 'Courier-Bold' },
  footer: { fontSize: 5, color: '#64748b', marginTop: 3 },
});

export const StaffCardTemplate = ({ data, facility, settings, labels }: StaffCardTemplateProps) => (
  <Document title={`${labels.staff_card} ${data.fullName}`}>
    <Page size={[CARD.width, CARD.height]} style={styles.page}>
      <View style={styles.header}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image has no alt */}
        {settings.showLogo && facility.logoUrl ? <Image src={facility.logoUrl} style={{ width: 14, height: 14 }} /> : null}
        <Text style={styles.facility}>{facility.name}</Text>
        <Text style={styles.title}>{labels.staff_card}</Text>
      </View>
      <View style={styles.body}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image has no alt */}
        {data.photo ? <Image src={data.photo} style={styles.photo} /> : <View style={styles.noPhoto} />}
        <View style={styles.identity}>
          {/* A name is never cut with a hyphen: it wraps between words. */}
          <Text style={styles.name} hyphenationCallback={(word) => [word]}>{data.fullName}</Text>
          <Text style={styles.role} hyphenationCallback={(word) => [word]}>{data.role}</Text>
          {data.department ? <Text style={styles.department} hyphenationCallback={(word) => [word]}>{data.department}</Text> : null}
          {data.matricule ? (
            <>
              <Text style={styles.label}>{labels.card_matricule}</Text>
              <Text style={styles.matricule}>{data.matricule}</Text>
            </>
          ) : null}
        </View>
        <QrCode text={data.qrText} side={QR_SIDE} />
      </View>
      <Text style={styles.footer}>{labels.staff_card_footer}</Text>
    </Page>
  </Document>
);
