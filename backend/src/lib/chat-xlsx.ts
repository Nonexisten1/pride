import { SaxesParser } from "saxes"
import { fromBufferPromise } from "yauzl"

export const xlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

const manifestName = "[Content_Types].xml"
const workbookName = "xl/workbook.xml"
const manifestNamespace = "http://schemas.openxmlformats.org/package/2006/content-types"
const workbookNamespaces = new Set([
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  "http://purl.oclc.org/ooxml/spreadsheetml/main",
])

function matchesWorkbookPart(name: string, xml: Buffer) {
  const encoding = (xml[0] === 0xff && xml[1] === 0xfe) ? "utf-16le" :
    (xml[0] === 0xfe && xml[1] === 0xff) ? "utf-16be" : "utf-8"
  const parser = new SaxesParser({ xmlns: true })
  let depth = 0
  let rootMatches = false
  let hasWorkbookType = false
  parser.on("doctype", () => { throw new Error("Unexpected XML doctype") })
  parser.on("opentag", tag => {
    depth++
    if (depth === 1) {
      rootMatches = name === manifestName
        ? tag.local === "Types" && tag.uri === manifestNamespace
        : tag.local === "workbook" && workbookNamespaces.has(tag.uri)
    }
    if (depth === 2 && tag.local === "Override" && tag.uri === manifestNamespace &&
        tag.attributes.PartName?.value === "/" + workbookName &&
        tag.attributes.ContentType?.value === xlsxContentType + ".main+xml") {
      hasWorkbookType = true
    }
  })
  parser.on("closetag", () => { depth-- })
  parser.write(new TextDecoder(encoding, { fatal: true }).decode(xml)).close()
  return rootMatches && (name !== manifestName || hasWorkbookType)
}

// Validate the workbook package without extracting sheets or evaluating formulas.
export async function isXlsx(bytes: Buffer) {
  try {
    const zip = await fromBufferPromise(bytes, { lazyEntries: true, strictFileNames: true })
    try {
      const names = new Set<string>()
      for await (const entry of zip.eachEntry()) {
        if (names.has(entry.fileName) || entry.isEncrypted()) return false
        names.add(entry.fileName)
        if (entry.fileName !== manifestName && entry.fileName !== workbookName) continue
        if (entry.uncompressedSize > 1024 * 1024) return false
        const stream = await zip.openReadStreamPromise(entry)
        const chunks: Buffer[] = []
        for await (const chunk of stream) chunks.push(chunk)
        if (!matchesWorkbookPart(entry.fileName, Buffer.concat(chunks))) return false
      }
      return names.has(manifestName) && names.has("_rels/.rels") && names.has(workbookName)
    } finally {
      zip.close()
    }
  } catch {
    return false
  }
}
