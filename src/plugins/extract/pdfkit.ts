import {execFileSync} from 'node:child_process'
import {z} from 'zod'

// Fixed helper only. PDF bytes travel through stdin and never become code,
// arguments, paths or module identifiers.
const extractor=[
  'import Foundation',
  'import PDFKit',
  'let data = FileHandle.standardInput.readDataToEndOfFile()',
  'guard let pdf = PDFDocument(data: data), !pdf.isLocked, pdf.pageCount > 0 else { exit(1) }',
  'var pages = [String]()',
  'for i in 0..<pdf.pageCount {',
  '  guard let page = pdf.page(at:i) else { exit(1) }',
  '  pages.append(page.string ?? "")',
  '}',
  'FileHandle.standardOutput.write(try JSONEncoder().encode(pages))'
].join('\n')

export function pdfPages(input:Buffer):string[] {
  if(process.platform!=='darwin') throw Error('PDF extraction requires macOS PDFKit and Swift')
  const cache=process.env.SWIFT_MODULECACHE_PATH
  const args=cache?['-module-cache-path',cache]:[]
  try {
    const raw=execFileSync('/usr/bin/swift',[...args,'-e',extractor],{
      input,encoding:'utf8',stdio:'pipe',maxBuffer:128*1024*1024,timeout:120_000
    })
    return z.array(z.string()).min(1).parse(JSON.parse(raw))
  } catch(cause) {
    throw Error('PDFKit could not extract this PDF. Check the input and the local Swift installation.',{cause})
  }
}
