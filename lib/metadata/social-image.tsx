import { ImageResponse } from 'next/og'
import { socialFontBase64 } from './social-font.generated'

// Bundle the licensed font for both Next and Workers without filesystem or CDN
// access during metadata evaluation. WOFF1 is supported by Satori.
const socialFont = Uint8Array.from(atob(socialFontBase64), character => character.charCodeAt(0)).buffer
export const socialImageSize = { width: 1200, height: 630 }
export function createSocialImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '58px 68px',
          background: '#f2f0e9',
          color: '#0b0b0a',
          fontFamily: 'Space Grotesk',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #969184',
            paddingBottom: 28,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div style={{ display: 'flex', flexDirection: 'column', width: 36, height: 36 }}>
              {[0, 1, 2].map((row) => (
                <div key={row} style={{ display: 'flex', height: 12 }}>
                  {[0, 1, 2].map((column) => (
                    <div
                      key={column}
                      style={{
                        display: 'flex',
                        width: 12,
                        height: 12,
                        background: (row + column) % 2 ? '#f2f0e9' : '#0b0b0a',
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <span style={{ fontSize: 24, letterSpacing: 5 }}>SHIPYARD</span>
          </div>
          <span style={{ fontSize: 15, color: '#625f55' }}>APPLICATIONS ON GENLAYER</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <span style={{ fontSize: 78, lineHeight: 1.02, letterSpacing: -4 }}>
            Intelligence, put to work.
          </span>
          <span style={{ fontSize: 27, lineHeight: 1.45, maxWidth: 920, color: '#625f55' }}>
            Discover contracts. Review an action. Sign with your wallet and follow the outcome.
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid #969184',
            paddingTop: 24,
            fontSize: 17,
          }}
        >
          <span>genshipyard.com</span>
          <span style={{ color: '#bf260f' }}>YOUR WALLET. REVIEWED ACTIONS.</span>
        </div>
      </div>
    ),
    {
      ...socialImageSize,
      fonts: [{ name: 'Space Grotesk', data: socialFont, weight: 400, style: 'normal' }],
    }
  )
}
