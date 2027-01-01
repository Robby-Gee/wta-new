import type { Metadata } from 'next'
import { Archivo } from 'next/font/google'
import './globals.css'
import { Providers } from '@/components/Providers'
import { Navigation } from '@/components/Navigation'

const archivo = Archivo({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-archivo', display: 'swap' })

export const metadata: Metadata = {
  title: 'WTA Fantasy League',
  description: 'A private fantasy league for WTA tennis',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={archivo.variable}>
      <body className="font-sans min-h-screen flex flex-col">
        <Providers>
          <Navigation />
          <main className="flex-1">{children}</main>
          <footer className="wrap py-8 text-xs text-muted">
            Draws and calendar from Wikipedia (CC BY-SA). Rankings: WTA.
          </footer>
        </Providers>
      </body>
    </html>
  )
}
