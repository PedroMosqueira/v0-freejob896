"use client"

import { Component, type ReactNode } from "react"
import { AlertCircle } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface DialogErrorBoundaryProps {
  children: ReactNode
  onClose: () => void
}

interface DialogErrorBoundaryState {
  hasError: boolean
}

// Keeps a crash inside a modal from replacing the whole page with the global error screen.
export class DialogErrorBoundary extends Component<DialogErrorBoundaryProps, DialogErrorBoundaryState> {
  state: DialogErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): DialogErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    console.error("Erro ao exibir o modal:", error)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <Dialog open onOpenChange={(open) => !open && this.props.onClose()}>
        <DialogContent className="flex flex-col items-center gap-3 py-10 text-center sm:max-w-sm">
          <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
          <DialogTitle>Não foi possível abrir o pedido</DialogTitle>
          <DialogDescription>Feche e tente de novo. Se continuar, recarregue a página.</DialogDescription>
          <Button onClick={this.props.onClose}>Fechar</Button>
        </DialogContent>
      </Dialog>
    )
  }
}
