// Reproduce the primary lockup on its original character grid. Separate rows
// keep whitespace, diagonal strokes and the cyan center stable as it scales.
const apex = [' %%#+', '*@@*+:', '+#*+-:', ' +=--', ' :--:']
const left = ['*%#*', '%@*+-', '#*+=-', '++=-:', ' --:']
const right = [' %%*-', '%@%*=', '##*+-', '-+=--', ' :--']
const hub = ['   +=', ' *%%#*:', ' %@@#*=', '+%%#*+-:', '=#**+--:', ' +++=--', ' :----:', '   ::']

function Rows({ x, y, lines }: { x: number; y: number; lines: string[] }) {
  return lines.map((line, i) => <text key={i} x={x} y={y + i * 14.4}>{line}</text>)
}

export function Brand() {
  return <svg className="brand-logo" viewBox="0 0 1092 338" role="img" aria-label="ASKĒ · Adaptive Semantic Knowledge Engine">
    <g fill="#FAFBFD" fontFamily="Geist Mono Variable,monospace" fontSize="19" fontWeight="660"
      letterSpacing="3" style={{ whiteSpace: 'pre' }} aria-hidden="true">
      <Rows x={133} y={17} lines={apex} />
      <Rows x={3} y={276} lines={left} />
      <Rows x={277} y={276} lines={right} />
      <g fill="#7891BE" fontWeight="550">
        {Array.from({ length: 13 }, (_, i) => <g key={i}>
          <text x={133 - i * 6.6} y={89 + i * 14.4}>{i < 10 ? '//' : '////'}</text>
          <text x={191 + i * 6.6 - (i < 10 ? 0 : 28)} y={89 + i * 14.4}>{i < 10 ? '\\\\' : '\\\\\\\\'}</text>
        </g>)}
        <Rows x={157} y={104} lines={['|', '|', '|', '|']} />
        <text x={89} y={307}>============</text>
      </g>
      <g fill="#22D3EE"><Rows x={117} y={147} lines={hub} /></g>
    </g>
    <g aria-hidden="true" fill="#FAFBFD">
      <text x={414} y={232} fontSize="216" fontWeight="700" letterSpacing=".13em">ASK</text>
      <path d="M980 76h108v28h-75v34h70v28h-70v38h76v28H980z" />
      <rect x="980" y="23" width="110" height="28" rx="14" fill="#22D3EE"/>
      <text x="421" y="300" fontFamily="Geist Mono Variable,monospace" fontWeight="500" fontSize="32"
        fill="#91A8D0" textLength="668">ADAPTIVE SEMANTIC KNOWLEDGE ENGINE</text>
    </g>
  </svg>
}
