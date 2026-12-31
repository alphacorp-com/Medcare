import { AlignmentType, BorderStyle, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { MapeReportData } from "./mape-data";
import { cell, formatWeekFr, sectionHeading } from "./rma3-docx";

// Word document of the weekly epidemiological surveillance sheet (docs/adr/0025): a draft the
// facility checks, completes by hand (laboratory confirmations) and passes on itself.

const NOTICE =
  "Brouillon généré par MedCare à partir des diagnostics codés de la semaine, à vérifier avant transmission au district. " +
  "La liste des maladies est une proposition tirée du modèle régional de l'OMS : elle se règle dans Paramètres (correspondance CIM-10, section MAPE) et doit être alignée sur la fiche remise par le district. " +
  "Un cas est un patient avec un diagnostic « nouveau cas » dans la semaine ; les cas suspects sont ceux dont le diagnostic est marqué « suspecté ». " +
  "Les cas confirmés au laboratoire ne sont pas calculés : la colonne est à remplir à la main. " +
  "Rien n'est envoyé à DHIS2. Les jours sont comptés en temps universel (UTC). " +
  "Contient des données de santé : à ne transmettre qu'aux destinataires habilités.";

const centered = (text: string, opts: { bold?: boolean; size?: number; italics?: boolean; before?: number; after?: number } = {}) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: opts.before, after: opts.after },
    children: [new TextRun({ text, bold: opts.bold, size: opts.size, italics: opts.italics })],
  });

function noticeTable(): Table {
  const border = { style: BorderStyle.SINGLE, size: 4, color: "E0A800" };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { fill: "FFF3CD" },
            borders: { top: border, bottom: border, left: border, right: border },
            children: [new Paragraph({ children: [new TextRun({ text: NOTICE, bold: true, italics: true })] })],
          }),
        ],
      }),
    ],
  });
}

function identificationTable(data: MapeReportData): Table {
  const { identification: id } = data;
  const rows: [string, string | null][] = [
    ["Formation sanitaire", id.facilityName],
    ["Région", id.region],
    ["District de santé", id.district],
    ["Aire de santé", id.healthArea],
    ["Gestionnaire des données", id.dataManagerName],
  ];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(([label, value]) => new TableRow({ children: [cell(label, { bold: true }), cell(value ?? "_______________________")] })),
  });
}

function diseaseTable(data: MapeReportData): Table {
  const header = ["N°", "Maladie ou événement", "Codes CIM-10", "Cas", "dont suspects", "Décès", "Confirmés au laboratoire", "Observations"];
  const total = (key: "cases" | "suspected" | "deaths") => String(data.rows.reduce((sum, row) => sum + row[key], 0));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: header.map((text) => cell(text, { bold: true, shaded: true })) }),
      ...data.rows.map(
        (row, index) =>
          new TableRow({
            children: [cell(String(index + 1)), cell(row.label), cell(row.icd10Ranges || "-"), cell(String(row.cases)), cell(String(row.suspected)), cell(String(row.deaths)), cell(""), cell("")],
          })
      ),
      new TableRow({
        children: [cell(""), cell("Total", { bold: true }), cell(""), cell(total("cases"), { bold: true }), cell(total("suspected"), { bold: true }), cell(total("deaths"), { bold: true }), cell(""), cell("")],
      }),
    ],
  });
}

export async function buildMapeDocument(data: MapeReportData, meta: { generatedByName: string; generatedByEmail: string }): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          centered("RÉPUBLIQUE DU CAMEROUN", { size: 18 }),
          centered("MINISTÈRE DE LA SANTÉ PUBLIQUE", { bold: true, before: 200 }),
          centered("SURVEILLANCE ÉPIDÉMIOLOGIQUE HEBDOMADAIRE (MAPE) - BROUILLON", { bold: true, size: 28, before: 200, after: 100 }),
          centered(`Période : ${formatWeekFr(data.period, data.week)}`, { bold: true, after: 200 }),
          noticeTable(),
          sectionHeading("Identification"),
          identificationTable(data),
          sectionHeading("Maladies et événements sous surveillance"),
          diseaseTable(data),
          new Paragraph({ spacing: { before: 300 }, children: [new TextRun({ text: "Une ligne à zéro signifie qu'aucun cas n'a été codé dans la semaine, pas qu'aucun cas n'a été vu : un diagnostic non codé n'est pas compté." })] }),
          new Paragraph({ spacing: { before: 300 }, children: [new TextRun({ text: "Nom, date et signature du responsable : ____________________________________________" })] }),
          new Paragraph({
            spacing: { before: 300 },
            children: [new TextRun({ italics: true, size: 16, text: `Généré le ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC par ${meta.generatedByName} (${meta.generatedByEmail}).` })],
          }),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
