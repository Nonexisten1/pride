import { SaxesParser } from "saxes"
import { fromBufferPromise } from "yauzl"

export const xlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

const manifestName = "[Content_Types].xml"
export const docxContentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
const manifestNamespace = "http://schemas.openxmlformats.org/package/2006/content-types"
// OOXML Transitional and Strict namespace identifiers are compared literally, never fetched.
function officeNamespaces(vocabulary: "spreadsheetml" | "wordprocessingml") {
  return new Set([
    `http://schemas.openxmlformats.org/${vocabulary}/2006/main`,
    `http://purl.oclc.org/ooxml/${vocabulary}/main`,
  ])
}

const spreadsheet = { name: "xl/workbook.xml", root: "workbook", contentType: xlsxContentType, namespaces: officeNamespaces("spreadsheetml") }
const document = { name: "word/document.xml", root: "document", contentType: docxContentType, namespaces: officeNamespaces("wordprocessingml") }

function matchesOfficePart(name: string, xml: Buffer, format: typeof spreadsheet) {
  const encoding = (xml[0] === 0xff && xml[1] === 0xfe) ? "utf-16le" :
    (xml[0] === 0xfe && xml[1] === 0xff) ? "utf-16be" : "utf-8"
  const parser = new SaxesParser({ xmlns: true })
  let depth = 0
  let rootMatches = false
  let hasMainType = false
  parser.on("doctype", () => { throw new Error("Unexpected XML doctype") })
  parser.on("opentag", tag => {
    depth++
    if (depth === 1) {
      rootMatches = name === manifestName
        ? tag.local === "Types" && tag.uri === manifestNamespace
        : tag.local === format.root && format.namespaces.has(tag.uri)
    }
    if (depth === 2 && tag.local === "Override" && tag.uri === manifestNamespace &&
        tag.attributes.PartName?.value === "/" + format.name &&
        tag.attributes.ContentType?.value === format.contentType + ".main+xml") {
      hasMainType = true
    }
  })
  parser.on("closetag", () => { depth-- })
  parser.write(new TextDecoder(encoding, { fatal: true }).decode(xml)).close()
  return rootMatches && (name !== manifestName || hasMainType)
}

export const isXlsx = (bytes: Buffer) => isOfficeFile(bytes, spreadsheet)
export const isDocx = (bytes: Buffer) => isOfficeFile(bytes, document)

async function isOfficeFile(bytes: Buffer, format: typeof spreadsheet) {
  try {
    const zip = await fromBufferPromise(bytes, { lazyEntries: true, strictFileNames: true })
    try {
      const names = new Set<string>()
      for await (const entry of zip.eachEntry()) {
        if (names.has(entry.fileName) || entry.isEncrypted()) return false
        names.add(entry.fileName)
        if (entry.fileName !== manifestName && entry.fileName !== format.name) continue
        if (entry.uncompressedSize > 1024 * 1024) return false
        const stream = await zip.openReadStreamPromise(entry)
        const chunks: Buffer[] = []
        for await (const chunk of stream) chunks.push(chunk)
        if (!matchesOfficePart(entry.fileName, Buffer.concat(chunks), format)) return false
      }
      return names.has(manifestName) && names.has("_rels/.rels") && names.has(format.name)
    } finally {
      zip.close()
    }
  } catch {
    return false
  }
}
