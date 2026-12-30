import Link from 'next/link';
import { api } from '../lib/api';
import { ProductCard, type Product } from '../components/product-card';
import { Reveal } from '../components/reveal';

type Category = { id: string; name: string; slug: string; description: string };

const categoryImages: Record<string, string> = {
  'sombreros-llaneros': '/categories/sombreros-llaneros.webp',
  'cotizas-alpargatas': '/categories/cotizas-alpargatas.webp',
  'ponchos-ropa-tradicional': '/categories/ponchos-ropa-tradicional.webp',
  'chinchorros-hamacas': '/categories/chinchorros-hamacas.webp',
  'marroquineria-cuero': '/categories/marroquineria-cuero.webp',
  'artesanias': '/categories/artesanias.webp',
  'instrumentos-musicales': '/categories/instrumentos-musicales.webp',
  'accesorios-decoracion': '/categories/accesorios-decoracion.webp',
  'gastronomia-regional': '/categories/gastronomia-regional.webp',
};

const marqueeWords = [
  'Orinoquía',
  'Oficio manual',
  'Atardecer llanero',
  'Tradición viva',
  'Villavicencio · Meta',
  'Tierra y cuero',
  'Hecho en Colombia',
];

export default async function Home() {
  let products: Product[] = [], categories: Category[] = [], unavailable = false;
  try {
    const [productResponse, categoryResponse] = await Promise.all([
      api<{ data: Product[] }>('/products?limit=4&featured=true'),
      api<{ data: Category[] }>('/categories'),
    ]);
    products = productResponse.data;
    categories = categoryResponse.data;
  } catch {
    unavailable = true;
  }

  return (
    <>
      <section className="home-hero">
        <div className="hero-image" aria-hidden="true" />
        <div className="hero-scrim" aria-hidden="true" />
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-content">
          <div className="eyebrow hero-eyebrow">
            <span /> Tradición que se lleva puesta
          </div>
          <h1>
            El llano vive
            <br />
            en cada <em>detalle</em>
            <span>.</span>
          </h1>
          <p>
            Objetos con historia, hechos para llevar contigo la fuerza tranquila y el calor dorado de los Llanos Orientales.
          </p>
          <div className="hero-actions">
            <Link className="button hero-cta" href="/productos">
              Explorar la colección <span>↗</span>
            </Link>
            <a className="hero-secondary-link" href="#categorias">
              Ver categorías
            </a>
          </div>
          <div className="hero-note">
            <span className="hero-note-line" /> CULTURA · OFICIO · ORIGEN
          </div>
        </div>
        <div className="hero-coordinate">
          4°08′N &nbsp; 73°38′W <span>VILLAVICENCIO · COLOMBIA</span>
        </div>
        <div className="hero-count">
          <span>01</span> — 03
        </div>
        <div className="hero-scroll" aria-hidden="true">
          <span />
        </div>
      </section>

      <div className="llanos-marquee" aria-hidden="true">
        <div className="marquee-track">
          {[...marqueeWords, ...marqueeWords].map((word, idx) => (
            <span className="marquee-item" key={`${word}-${idx}`}>
              {word}
              <b>✦</b>
            </span>
          ))}
        </div>
      </div>

      <Reveal as="section" className="home-intro container">
        <div className="intro-stamp">
          <span>DE LA</span>
          <strong>TIERRA</strong>
          <span>LLANERA</span>
        </div>
        <div>
          <div className="eyebrow">Una tierra que inspira</div>
          <p className="intro-copy">
            El paisaje abierto, las manos que crean, las costumbres que permanecen. Reunimos piezas que cuentan un poco de esa historia.
          </p>
        </div>
        <Link className="text-link" href="/productos">
          Conoce la tienda <span>↗</span>
        </Link>
      </Reveal>

      <section id="categorias" className="home-section categories-section">
        <div className="container">
          <Reveal className="section-heading editorial-heading">
            <div>
              <div className="eyebrow">Encuentra tu camino</div>
              <h2>
                Raíces distintas,
                <br />
                <em>un mismo horizonte.</em>
              </h2>
            </div>
            <span className="section-index">01 / CATEGORÍAS</span>
          </Reveal>

          {unavailable ? (
            <div className="notice error" role="status">
              No pudimos conectar con la tienda. Intenta nuevamente más tarde.
            </div>
          ) : categories.length ? (
            <div className="category-grid">
              {categories.slice(0, 4).map((category, index) => {
                const bg = categoryImages[category.slug];
                return (
                  <Reveal key={category.id} delay={index * 90} className="category-reveal">
                    <Link
                      href={`/productos?category=${category.slug}`}
                      className={`category-card category-tone-${index % 4}`}
                    >
                      {bg && (
                        <img
                          className="category-bg-img"
                          src={bg}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                        />
                      )}
                      <div className="category-scrim" aria-hidden="true" />
                      <div className="category-top">
                        <span className="category-art-number">0{index + 1}</span>
                        <span className="category-arrow-badge" aria-hidden="true">↗</span>
                      </div>
                      <div className="category-copy">
                        <span className="category-kicker">COLECCIÓN {String(index + 1).padStart(2, '0')}</span>
                        <h3>{category.name}</h3>
                        <p>{category.description || 'Piezas con identidad y oficio llanero.'}</p>
                        <span className="category-link">
                          Explorar <b>→</b>
                        </span>
                      </div>
                    </Link>
                  </Reveal>
                );
              })}
            </div>
          ) : (
            <div className="empty category-empty">
              <span className="empty-mark">R</span>
              <h3>Las colecciones están tomando forma</h3>
              <p>Cuando publiquemos las categorías, las encontrarás aquí.</p>
              <Link className="text-link" href="/productos">
                Ver catálogo <span>↗</span>
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="home-section featured-section container">
        <Reveal className="section-heading editorial-heading">
          <div>
            <div className="eyebrow">Selección de la casa</div>
            <h2>
              Piezas para <em>quedarse.</em>
            </h2>
          </div>
          <Link className="text-link" href="/productos">
            Ver toda la colección <span>↗</span>
          </Link>
        </Reveal>

        {unavailable ? null : products.length ? (
          <div className="grid product-grid">
            {products.map((p, index) => (
              <Reveal key={p.id} delay={index * 95}>
                <ProductCard product={p} />
              </Reveal>
            ))}
          </div>
        ) : (
          <div className="empty featured-empty">
            <div className="empty-sun" aria-hidden="true" />
            <div>
              <span className="eyebrow">Pronto en la tienda</span>
              <h3>Estamos preparando piezas especiales.</h3>
              <p>El catálogo mostrará aquí únicamente productos publicados y disponibles.</p>
            </div>
            <Link className="text-link" href="/productos">
              Explora el catálogo <span>↗</span>
            </Link>
          </div>
        )}
      </section>

      <section className="home-values container">
        <Reveal delay={0} className="value-item">
          <span className="value-num">01</span>
          <h3>Esencia llanera</h3>
          <p>Diseños y objetos inspirados en el horizonte, los esteros y la cultura viva del Meta y la Orinoquía.</p>
        </Reveal>
        <Reveal delay={100} className="value-item">
          <span className="value-num">02</span>
          <h3>Oficio atemporal</h3>
          <p>Formas nobles pensadas para perdurar y acompañar historias cotidianas con carácter propio.</p>
        </Reveal>
        <Reveal delay={200} className="value-item">
          <span className="value-num">03</span>
          <h3>Compra serena</h3>
          <p>Catálogo claro, precios expresados en COP y seguimiento transparente en cada etapa de tu pedido.</p>
        </Reveal>
      </section>

      <Reveal as="section" variant="fade" className="story-band">
        <div className="story-art" aria-hidden="true">
          <div className="story-art-frame" />
          <span>LL</span>
        </div>
        <div className="story-copy">
          <div className="eyebrow">Hecho con sentido</div>
          <h2>
            La autenticidad
            <br />
            no necesita <em>prisa.</em>
          </h2>
          <p>
            Creemos en los objetos que duran, en las historias que se comparten alrededor del café y en el valor de hacer las cosas con cuidado.
          </p>
          <Link href="/productos" className="story-link">
            Descubrir la tienda <span>↗</span>
          </Link>
        </div>
        <span className="story-side-label">ORINOQUÍA · COLOMBIA</span>
      </Reveal>
    </>
  );
}
