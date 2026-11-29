import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { importDocx, ImportError } from './importDocx'
import { parse } from './parse'
import { adoptCover } from './cover'
import { DEFAULTS } from './types'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const P = (t: string, pPr = '') => `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
async function make(body: string, extra: Record<string, string> = {}) {
  const z = new JSZip()
  z.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  z.file('word/document.xml', `<w:document ${W}><w:body>${body}</w:body></w:document>`)
  for (const [k, v] of Object.entries(extra)) z.file(k, v)
  return z.generateAsync({ type: 'uint8array' })
}
async function main() {
  // titres par style (nom ou identifiant), gras, italique, tableau, puces : tout est repris
  const styles = `<w:styles ${W}><w:style w:styleId="Titre1"><w:name w:val="heading 1"/></w:style></w:styles>`
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`
  const r = await importDocx(await make(
    P('Introduction', '<w:pStyle w:val="Titre1"/>') + P('Un texte &amp; des « accents » éàç.') +
    P('Item', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>') +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p><w:p><w:r><w:t>suite</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
    { 'word/styles.xml': styles, 'word/numbering.xml': numbering }))
  const b = parse(r.text)
  assert.deepEqual(b.map(x => x.t), ['h', 'p', 'li', 'table'])
  assert.equal((b[1] as { text: string }).text, 'Un texte & des « accents » éàç.')
  assert.deepEqual((b[3] as { rows: string[][] }).rows.map(x => x.length), [2, 2])
  assert.ok(r.text.includes('suite'))
  // texte supprimé (modification suivie) : ignoré ; texte masqué : ignoré ; aucune phrase visible perdue
  const t = await importDocx(await make(`<w:p><w:r><w:t>Gardé</w:t></w:r><w:del><w:r><w:delText>Supprimé</w:delText></w:r></w:del><w:ins><w:r><w:t> inséré</w:t></w:r></w:ins></w:p>`))
  assert.equal(t.text, 'Gardé inséré')
  // sommaire Word (champ TOC) et son titre : retirés
  const toc = await importDocx(await make(P('Table des matières') + '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> TOC \\o "1-3" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Intro 3</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>' + P('Vrai texte.')))
  assert.equal(toc.text, 'Vrai texte.')
  // gras découpé par Word (« 2 » gras, « . » gras+italique, espace italique, « La prévision » gras) : un seul titre en gras, jamais « **2****.** »
  const R = (t: string, rPr = '') => `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`
  const frag = await importDocx(await make('<w:p>' + R('2', '<w:b/>') + R('.', '<w:b/><w:i/>') + R(' ', '<w:i/>') + R('La prévision', '<w:b/>') + R(' : C’est le fait d’analyser les besoins futurs de l’entreprise.') + '</w:p>'))
  assert.ok(frag.text.startsWith('**2. La prévision** :'), frag.text)
  // page de garde Word sans étiquettes (lignes courtes avant le 1er saut de page) : rangée dans les champs, jamais dans les titres ni dans le texte
  const PB = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
  const long = 'Texte du devoir à rendre. '.repeat(12)
  const gd = await importDocx(await make(P('GESTION DES STOCKS') + P('EXAMEN SEQUENCE 1') + P('JEAN KOUA PAUL') + P('LICENCE 3 LOGISTIQUE X') + PB + P(long)))
  const gc = adoptCover(gd.text, DEFAULTS, true)
  assert.deepEqual([gc.s.cover.title, gc.s.cover.kind, gc.s.cover.author, gc.s.cover.group, gc.s.cover.enabled], ['GESTION DES STOCKS', 'EXAMEN SEQUENCE 1', 'JEAN KOUA PAUL', 'LICENCE 3 LOGISTIQUE X', true])
  assert.ok(!gc.text.includes('@@') && gc.text.startsWith('Texte du devoir') && !gc.text.includes('GESTION'))
  // une 1re page faite de vraies phrases, ou un document d'une seule page, n'est PAS une page de garde
  const np = await importDocx(await make(P('Une phrase complète qui finit par un point pour le test.') + P('Une autre phrase complète pour ce test.') + PB + P(long)))
  assert.ok(!np.text.includes('@@COVER@@'))
  const one = await importDocx(await make(P('TITRE') + P('AUTEUR') + P('Court.') + PB))
  assert.ok(!one.text.includes('@@COVER@@') && one.text.includes('TITRE'))
  // erreurs claires
  await assert.rejects(() => importDocx(new Uint8Array([1, 2, 3, 4])), ImportError)
  await assert.rejects(() => importDocx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), /\.doc/)
  await assert.rejects(async () => importDocx(await make('')), ImportError)
  console.log('import Word : OK')
}
main()
