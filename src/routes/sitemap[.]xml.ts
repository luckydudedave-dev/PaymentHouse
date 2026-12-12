
import { createFileRoute } from '@tanstack/react-router'

const SITE_URL = 'https://paymenthouse.net'

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const pages = [
           '/',
  '/about',
  '/coins',
  '/contact',
  '/faq',
  '/pricing',
  '/privacy',
  '/security',
  '/services',
  '/terms',
        ]

        const urls = pages
          .map(
            (page) => `
              <url>
                <loc>${SITE_URL}${page}</loc>
              </url>
            `,
          )
          .join('')

        const xml = `<?xml version="1.0" encoding="UTF-8"?>
          <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
            ${urls}
          </urlset>`

        return new Response(xml, {
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
          },
        })
      },
    },
  },
})
