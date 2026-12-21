import '@fontsource-variable/dm-sans'
import '@fontsource-variable/newsreader'
import './globals.css'

export const metadata = {
  title: 'Pentice | Guest arrivals',
  description: 'Pre-arrival house rules and guest follow-up',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
