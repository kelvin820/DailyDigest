"""Create small Latin web fonts; original complete fonts remain for PDF export."""
from pathlib import Path
from fontTools import subset
root=Path(__file__).resolve().parent.parent/'public/fonts'
for original,name in [('NotoSans-Regular.ttf','dd-sans-latin-v1.ttf'),('Newsreader.ttf','dd-serif-latin-v1.ttf')]:
 options=subset.Options()
 font=subset.load_font(str(root/original),options)
 operation=subset.Subsetter(options=options)
 operation.populate(unicodes=list(range(0x250))+list(range(0x2000,0x2070))+list(range(0x20a0,0x20d0))+list(range(0x2190,0x2200)))
 operation.subset(font)
 subset.save_font(font,str(root/name),options)
 print(f'{name}: {(root/name).stat().st_size:,} bytes')
