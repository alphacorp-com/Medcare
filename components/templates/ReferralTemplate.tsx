import React from 'react';
import { Page, Text, View, Document, StyleSheet, Image } from '@react-pdf/renderer';
import type { PdfFacility, PdfSettings } from './types';
import { TemplateFooterText } from './TemplateExtras';

// Referral slip handed to the crew or the family when a patient leaves for another facility
// (docs/adr/0013). Everything printed comes translated in the data, built by
// components/transport/stay-referrals.tsx from the stay.

export interface ReferralSlipData {
  title: string;
  number: string;
  // Short facts shown as a grid: [label, value].
  facts: [string, string][];
  // Free-text blocks: [heading, text].
  sections: [string, string][];
  signatureLabel: string;
  signedBy: string;
}

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 9.5, color: '#334155', fontFamily: 'Helvetica' },
  header: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingBottom: 10, marginBottom: 14 },
  facility: { fontSize: 12, fontWeight: 'bold', color: '#0f172a' },
  title: { fontSize: 15, fontWeight: 'bold', color: '#0f172a', marginBottom: 2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  fact: { width: '50%', paddingVertical: 4, paddingRight: 10 },
  factLabel: { fontSize: 7.5, color: '#64748b', textTransform: 'uppercase' },
  factValue: { fontSize: 10, fontWeight: 'bold', color: '#0f172a' },
  section: { marginTop: 10 },
  sectionTitle: { fontSize: 8, fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase', marginBottom: 3 },
  sectionText: { lineHeight: 1.4 },
  signature: { marginTop: 36, alignSelf: 'flex-end', width: '45%', borderTopWidth: 0.5, borderTopColor: '#94a3b8', paddingTop: 4, textAlign: 'center', color: '#64748b' },
  footer: { position: 'absolute', bottom: 18, left: 36, right: 36, textAlign: 'center', fontSize: 7, color: '#94a3b8' },
});

export const ReferralTemplate = ({ data, facility, settings }: { data: ReferralSlipData; facility: PdfFacility; settings: PdfSettings }) => (
  <Document>
    <Page size="A4" style={styles.page}>
      <View style={styles.header} fixed>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image has no alt */}
          {settings.showLogo && facility.logoUrl ? <Image src={facility.logoUrl} style={{ width: 36, height: 36 }} /> : null}
          <View>
            <Text style={styles.facility}>{facility.name}</Text>
            <Text>{facility.address}</Text>
            <Text>{[facility.phone, facility.email].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
        <View style={{ textAlign: 'right' }}>
          <Text style={styles.title}>{data.title}</Text>
          <Text style={{ fontWeight: 'bold' }}>{data.number}</Text>
        </View>
      </View>

      <View style={styles.facts}>
        {data.facts.map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <Text style={styles.factLabel}>{label}</Text>
            <Text style={styles.factValue}>{value}</Text>
          </View>
        ))}
      </View>

      {data.sections.map(([heading, text]) => (
        <View key={heading} style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>{heading}</Text>
          <Text style={styles.sectionText}>{text}</Text>
        </View>
      ))}

      <View style={styles.signature}>
        <Text>{data.signatureLabel}</Text>
        <Text style={{ color: '#0f172a', marginTop: 2 }}>{data.signedBy}</Text>
      </View>
      <TemplateFooterText settings={settings} />
      <Text style={styles.footer} fixed render={({ pageNumber, totalPages }) => `${data.number} — ${facility.name} — ${pageNumber} / ${totalPages}`} />
    </Page>
  </Document>
);
