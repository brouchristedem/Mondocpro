import type { Cover, Settings } from './types'
import { stripToc, kindOf } from './parse'

/**
 * Lit le début du texte collé : si une page de garde y est déjà écrite (thème, auteur, encadreur,
 * année, école…), les infos sont reprises automatiquement et ces lignes sortent du corps du document.
 */
export interface Detected { cover: Partial<Pick<Cover, 'school' | 'kind' | 'title' | 'author' | 'supervisor' | 'year' | 'group' | 'extras'>>; body: string }

const L = (re: string) => new RegExp(`^(?:${re})\\s*[:：]\\s*(.+)$`, 'i')
const TITLE = L('th[èe]me|sujet|titre|intitul[ée]|objet')
const AUTHOR = L('pr[ée]sent[ée]e?\\s+par|r[ée]alis[ée]e?\\s+par|r[ée]dig[ée]e?\\s+par|[ée]labor[ée]e?\\s+par|soutenu(?:e)?\\s+par|pr[ée]par[ée]e?\\s+par|auteurs?|[ée]tudiants?|[ée]l[èe]ve|stagiaire|[ée]tudiante?|candidate?|nom(?:\\s+et\\s+pr[ée]noms?)?|par')
/** Sans deux-points : « Réalisé par Awa Koné », « Sous la direction de Dr Yao ». */
const AUTHOR_NC = /^(?:pr[ée]sent[ée]|r[ée]alis[ée]|r[ée]dig[ée]|[ée]labor[ée]|pr[ée]par[ée]|soutenu)e?\s+par\s+(?![:：])(.+)$/i
const SUPERVISOR_NC = /^(?:sous\s+la\s+direction\s+(?:de\s+la|de|du)|encadr[ée]e?\s+par)\s+(?![:：])(.+)$/i
const SUPERVISOR = L('encadr(?:eur|eure|ant|ante)(?:\\s+(?:acad[ée]mique|p[ée]dagogique|professionnel(?:le)?))?|encadr[ée]e?\\s+par|directeur\\s+de\\s+(?:m[ée]moire|th[èe]se)|directrice\\s+de\\s+(?:m[ée]moire|th[èe]se)|sous\\s+la\\s+direction\\s+(?:de|du|de\\s+la)|superviseure?|tuteur|tutrice|professeur|enseignant|enseignante|formateur|formatrice|responsable|ma[iî]tre\\s+de\\s+stage|encadreur\\s+professionnel|charg[ée]e?\\s+de\\s+cours')
const GROUP = L('groupe(?:\\s*/\\s*fili[èe]re)?|fili[èe]re|niveau|classe|parcours|sp[ée]cialit[ée]|option')
const SCHOOL_LBL = L('[ée]tablissement|universit[ée]|institut|[ée]cole|facult[ée]|entreprise|soci[ée]t[ée]|organisme|structure|d[ée]partement')
const YEAR = /(?:ann[ée]e\s+(?:acad[ée]mique|universitaire|scolaire)|ann[ée]e|session)?\s*[:：]?\s*((?:19|20)\d{2}\s*[-–/]\s*(?:19|20)?\d{2})\s*$/i
const SCHOOL = /^(universit[ée]|minist[èe]re|r[ée]publique|groupe scolaire|centre de formation|institut|[ée]cole|ecole|facult[ée]|haute\s+[ée]cole|centre|lyc[ée]e|iua\b)/i
const KIND = /^(m[ée]moire|rapport|th[èe]se|projet|dossier|travail|expos[ée]|atelier|livrable|devoir|tp|td|cas pratique|[ée]tude de cas|compte[- ]rendu|note de synth[èe]se|portfolio|journal de stage)\b/i
const END = /^(exercices?(?:\s*\d+)?|questions?|introduction|remerciements?|d[ée]dicace|r[ée]sum[ée]|abstract|avant-propos|sommaire|table des mati[èe]res|liste des .+|chapitre\s+[\dIVXLC]+|partie\s+[\dIVXLC]+)\b/i
/** « A. … », « 1. … », « II. … » : début d'un vrai titre du corps, jamais une ligne de page de garde. */
/** Un vrai titre du corps (« 1. », « 1.1 », « A. », « II. », « Chapitre 1 »…) : la page de garde s'arrête avant. Les lignes en MAJUSCULES, courantes sur une page de garde, ne comptent pas. */
const isBodyHead = (t: string) => { const k = kindOf(t); return k !== null && k !== 'caps' && k !== 'plain' && k !== 'special' }
const EXTRA = /^([A-ZÀ-Ý][^:：]{1,32}?)\s*[:：]\s*(\S.{0,100})$/
const unq = (t: string) => t.trim().replace(/^[«"“'‘]+|[»"”'’]+$/g, '').trim()

/** Marqueurs écrits par l'import Word autour de la page de garde du document (voir importDocx.ts) : jamais visibles, ils sortent du texte. */
const COVER_OPEN = '@@COVER@@', COVER_CLOSE = '@@/COVER@@'
/** Pages de garde sans étiquettes : « EXAMEN SEQUENCE 1 », « LICENCE 3 LOGISTIQUE X » (le titre, lui, est la 1re ligne libre). */
const KIND_U = /^(m[ée]moire|rapport|th[èe]se|projet|dossier|travail|expos[ée]|atelier|livrable|devoir|tp|td|cas pratique|[ée]tude de cas|compte[- ]rendu|note de synth[èe]se|portfolio|journal de stage|examen|partiel|contr[ôo]le|[ée]valuation|interrogation|composition|s[ée]minaire|fiche)\b/i
const GROUP_U = /\b(licence|master|bts|dut|dts|bachelor|doctorat|ing[ée]nieur|cycle|promotion|fili[èe]re|classe|niveau|l[1-3]|m[12])\b/i
/** « BROU YAO CHRIST EDEM », « Awa Koné » : 2 à 5 mots, des lettres seulement, chaque mot commence par une majuscule (sauf « de », « du », « la »…). */
const PARTICLE = /^(de|du|la|le|van|von|da|dos|di|el|al|bin|ben)$/i
const looksName = (t: string) => {
  const w = t.split(/\s+/)
  return /^[A-Za-zÀ-ÿ'’. -]+$/.test(t) && w.length >= 2 && w.length <= 5 && t.length <= 50 && w.every(x => /^[A-ZÀ-ÝŒ]/.test(x) || PARTICLE.test(x))
}

/**
 * Range les lignes d'une page de garde dans les champs du site. Les lignes avec étiquette (« Thème : », « Présenté par : »…) sont lues comme
 * dans le texte collé ; les autres (page de garde Word sans étiquettes) par leur contenu : type de document (« EXAMEN… »), filière
 * (« LICENCE 3… »), établissement, année ; la 1re ligne restante est le titre, la suivante qui ressemble à un nom est l'auteur,
 * le reste va dans « Autres lignes ». Chaque ligne trouve sa place : rien ne disparaît.
 */
export function coverFromLines(raw: string[]): Detected['cover'] | null {
  const lines = raw.map(l => unq(l.replace(/\*+/g, ' ').replace(/\s+/g, ' ')).trim()).filter(Boolean)
  if (!lines.length) return null
  const c: Detected['cover'] = {}
  const free: string[] = []
  for (const t of lines) {
    let m: RegExpMatchArray | null
    if ((m = t.match(TITLE))) c.title = unq(m[1])
    else if ((m = t.match(SUPERVISOR_NC))) c.supervisor = unq(m[1])
    else if ((m = t.match(AUTHOR_NC))) c.author = unq(m[1])
    else if ((m = t.match(SUPERVISOR))) c.supervisor = unq(m[1])
    else if ((m = t.match(AUTHOR))) c.author = unq(m[1])
    else if ((m = t.match(GROUP))) c.group = unq(m[1])
    else if ((m = t.match(SCHOOL_LBL))) c.school = unq(m[1])
    else if ((m = t.match(YEAR)) && t.length < 60 && !t.replace(m[1], '').replace(/ann[ée]e|acad[ée]mique|universitaire|scolaire|session|[:：\s]/gi, '')) c.year = m[1].replace(/\s+/g, '').replace('/', '-')
    else if (SCHOOL.test(t) && !c.school && t.length < 120) c.school = t
    else if (KIND_U.test(t) && t.length < 70 && !c.kind) c.kind = t.toUpperCase()
    else if (GROUP_U.test(t) && t.length < 70 && !c.group) c.group = t
    else free.push(t)
  }
  if (!c.title && free.length) c.title = free.shift()
  if (!c.author) { const k = free.findIndex(looksName); if (k >= 0) c.author = free.splice(k, 1)[0] }
  if (free.length) c.extras = free
  return c
}

export function extractCover(src: string): Detected {
  const all = src.replace(/\r/g, '').split('\n')
  // page de garde repérée par l'import Word (tout ce qui précède le 1er saut de page)
  const open = all.findIndex(l => l.trim() === COVER_OPEN)
  if (open >= 0) {
    const close = all.findIndex((l, i) => i > open && l.trim() === COVER_CLOSE)
    const rest = (close > open ? [...all.slice(0, open), ...all.slice(close + 1)] : all.filter(l => l.trim() !== COVER_OPEN)).join('\n')
    const found = close > open ? coverFromLines(all.slice(open + 1, close)) : null
    if (!found) return extractCover(close > open ? [...all.slice(open + 1, close), '', rest].join('\n') : rest)
    const inner = extractCover(rest)
    return { cover: { ...inner.cover, ...found }, body: inner.body.replace(/^\s+/, '') }
  }
  const lines = stripToc(all)
  const cover: Detected['cover'] = {}
  let end = -1
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    const t = lines[i].trim()
    if (/^#{1,4}\s/.test(t) || (END.test(t) && t.length < 80) || isBodyHead(t) || t.length > 180) { end = i; break }
  }
  if (end < 0) end = Math.min(lines.length, 40) // pas de titre ensuite : tout le début est candidat (rien n'est retiré sans 2 informations reconnues)

  const drop: number[] = []
  let hits = 0
  let loose = ''
  let looseAt = -1
  let free = -1
  const extras: number[] = []
  for (let i = 0; i < end; i++) {
    const t = lines[i].trim()
    if (!t) continue
    let m: RegExpMatchArray | null
    if ((m = t.match(TITLE))) { cover.title = unq(m[1]); hits++ }
    else if ((m = t.match(SUPERVISOR_NC))) { cover.supervisor = unq(m[1]); hits++ }
    else if ((m = t.match(AUTHOR_NC))) { cover.author = unq(m[1]); hits++ }
    else if ((m = t.match(SUPERVISOR))) { cover.supervisor = unq(m[1]); hits++ }
    else if ((m = t.match(AUTHOR))) { cover.author = unq(m[1]); hits++ }
    else if ((m = t.match(GROUP))) { cover.group = unq(m[1]); hits++ }
    else if ((m = t.match(SCHOOL_LBL))) { cover.school = unq(m[1]); hits++ }
    else if ((m = t.match(YEAR)) && t.length < 60) { cover.year = m[1].replace(/\s+/g, '').replace('/', '-'); hits++ }
    else if (SCHOOL.test(t) && !cover.school && t.length < 120) { cover.school = t; hits++ }
    else if (KIND.test(t) && t.length < 70 && !/[.;]$/.test(t)) { cover.kind = t.toUpperCase(); hits++ }
    else if (/^page\s+de\s+garde$/i.test(t)) { /* simple étiquette */ }
    else {
      // ligne non reconnue : elle reste dans le texte (rien ne disparaît), sauf si elle devient le titre
      if (!loose && t.length >= 12 && /^[«"“]/.test(t)) { loose = unq(t); looseAt = i }
      else if (!loose && t.length >= 20 && t === t.toUpperCase() && !cover.title) { loose = t; looseAt = i }
      else if (EXTRA.test(t) && !/[.;]$/.test(t)) extras.push(i) // « Module : Logistique », « Date : … » : gardé sur la page de garde
      else if (free < 0 && t.length >= 4 && t.length <= 150 && !/[.;:]$/.test(t)) free = i
      continue
    }
    drop.push(i)
  }
  if (hits < 2) return { cover: {}, body: lines.join('\n') }
  if (!cover.title && loose) { cover.title = loose; drop.push(looseAt) }
  else if (!cover.title && free >= 0) { cover.title = unq(lines[free]); drop.push(free) } // à défaut : 1re ligne libre = thème
  if (extras.length) { cover.extras = extras.map(i => lines[i].trim().replace(/\s*[:：]\s*/, ' : ')); drop.push(...extras) }
  const body = lines.filter((_, i) => !drop.includes(i)).join('\n').replace(/^\s+/, '')
  return { cover, body }
}

/** Infos de la page de garde qui appartiennent à UN document (le gabarit, le logo et « activée » restent). */
export const BLANK_COVER_INFO = { school: '', kind: '', title: '', author: '', group: '', extras: [] as string[], supervisor: '', year: '' }

/**
 * Page de garde écrite au début d'un texte : ses infos passent dans les réglages et sortent du texte.
 * fresh = le texte remplace tout le précédent (collage dans une zone vide, import Word) : les infos de l'ancien
 * document sont d'abord effacées, pour qu'elles ne se retrouvent pas sur la page de garde du nouveau.
 */
export function adoptCover(t: string, base: Settings, fresh = false): { text: string; s: Settings } {
  const b: Settings = fresh ? { ...base, cover: { ...base.cover, ...BLANK_COVER_INFO } } : base
  const m = extractCover(t)
  // rien trouvé : le texte reste tel quel (seuls d'éventuels marqueurs de l'import Word sont retirés)
  if (!Object.keys(m.cover).length) return { text: t.includes('@@') ? t.split('\n').filter(l => l.trim() !== COVER_OPEN && l.trim() !== COVER_CLOSE).join('\n') : t, s: b }
  return { text: m.body, s: { ...b, cover: { ...b.cover, ...m.cover, enabled: true } } }
}
