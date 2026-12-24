import type { ReactNode } from 'react'
import { TopBar } from './TopBar'

export const PublicShell = ({ children }: { children: ReactNode }) => (
  <div className="public"><TopBar />{children}</div>
)
