import Image from 'next/image'

const screens = [
  {
    id: 'discovery',
    title: 'Find an application',
    description:
      'Search recorded deployments, choose an environment, and inspect the available evidence.',
    href: '/registry',
    link: 'Explore applications',
    alt: 'Shipyard discovery page with application search, environment filters, and recorded deployments'
  },
  {
    id: 'application',
    title: 'Use its supported actions',
    description:
      'Read the publisher’s description and use configured forms. Wallet actions include a review before submission.',
    href: '/interact/0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b?network=studionet',
    link: 'Open this test application',
    alt: 'Shipyard application page showing the published description, deployment evidence, and configured actions'
  }
]

export default function ProductScreens() {
  return (
    <section id="product" className="sec-pad sec-paper" aria-labelledby="product-heading">
      <div className="wrap">
        <header className="sec-head">
          <div>
            <p className="sec-index">INSIDE SHIPYARD</p>
            <h2 id="product-heading" className="sec-title">
              From discovery
              <br />
              <em>to an action.</em>
            </h2>
          </div>
          <p className="sec-blurb">
            Real screens from the application. The example uses Studionet, a temporary testing
            environment whose state can reset.
          </p>
        </header>
        <div className="product-screens">
          {screens.map((screen) => (
            <figure className="product-screen" key={screen.id}>
              <a className="product-screen-image" href={screen.href} aria-label={screen.link}>
                {(['light', 'dark'] as const).map((theme) => (
                  <Image
                    key={theme}
                    className={`product-capture product-capture-${theme}`}
                    src={`/product/${screen.id}-${theme}.png`}
                    width={1440}
                    height={1000}
                    sizes="(max-width: 900px) 90vw, 44vw"
                    alt={screen.alt}
                    unoptimized
                  />
                ))}
              </a>
              <figcaption>
                <h3>{screen.title}</h3>
                <p>{screen.description}</p>
                <a href={screen.href}>{screen.link} ↗</a>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
