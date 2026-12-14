import test from 'node:test'
import assert from 'node:assert/strict'
import {sha} from '../../engine/codec.js'
import {prepareSource,resolveLocator} from '../../engine/sources.js'

function pdf() {
  const stream='BT\n/F1 12 Tf\n48 720 Td\n(Proof of receipt) Tj\nET\n'
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream',
  ]
  let out='%PDF-1.4\n'
  const offsets=['0000000000 65535 f ']
  for(const [i,item] of objects.entries()){
    offsets.push(String(out.length).padStart(10,'0')+' 00000 n ')
    out+=(i+1)+' 0 obj\n'+item+'\nendobj\n'
  }
  return Buffer.from(out+'xref\n0 6\n'+offsets.join('\n')+'\ntrailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n'+out.length+'\n%%EOF\n')
}

test('PDF intake pins the original, extractor and derived page text',()=>{
  if(process.platform!=='darwin'){
    assert.throws(()=>prepareSource('proof.pdf',pdf(),{},512),/macOS/)
    return
  }
  const input=pdf(),{file,pages}=prepareSource('proof.pdf',input,{},512)
  assert.equal(file.id,sha(input))
  assert.equal(file.extractor,'pdfkit/1')
  assert.equal(file.textHash,sha(pages.join('\f')))
  assert.equal(resolveLocator({file:file.id,kind:'page',start:1,end:1},file,pages).trim(),'Proof of receipt')
  assert.throws(()=>prepareSource('bad.pdf',Buffer.from('invalid'),{},512),/PDFKit/)
})
