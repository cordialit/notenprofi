// macOS: osascript -l JavaScript tests/split.js "$PWD"
ObjC.import('PDFKit')
function run(args){ const base=args[0]
 const url=name=>$.NSURL.fileURLWithPath(base+'/'+name+'.pdf')
 const doc=$.PDFDocument.alloc.initWithURL(url('can-can-cello'))
 if(Number(doc.pageCount)!==5) throw Error('Can-Can mit fünf Seiten erwartet')
 for(const n of [4,5]){
 const out=$.PDFDocument.alloc.init
 out.insertPageAtIndex(doc.pageAtIndex(n-1).copy,0)
 if(!out.writeToURL(url('private/cello-'+n))) throw Error('PDF-Ausgabe fehlgeschlagen')
 }
}
