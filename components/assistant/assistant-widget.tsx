"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Bot, LoaderCircle, Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import {
  requestHistory,
  assistantPlainText,
  MAX_MESSAGE_LENGTH,
  type ChatMessage,
} from "@/lib/ai/messages"
import siteConfig from "@/site.config.mjs"

const greeting = `Hola, soy ${siteConfig.assistantName}, tu asistente de IA. ¿En qué puedo ayudarte hoy?`

export function AssistantWidget() {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [viewport, setViewport] = useState<{
    height: number
    bottom: number
  } | null>(null)
  const busy = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const conversation = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Una conversación nunca debe sobrevivir a un cambio de cuenta.
    let previous: string | null | undefined
    const { data } = createClient().auth.onAuthStateChange(
      (_event, session) => {
        const identity = session?.user.id ?? null
        if (previous !== undefined && previous !== identity) {
          controller.current?.abort()
          busy.current = false
          setPending(false)
          setMessages([])
          setDraft("")
          setError("")
        }
        previous = identity
      }
    )
    return () => {
      data.subscription.unsubscribe()
      controller.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    composer.current?.focus({ preventScroll: true })
    const visual = window.visualViewport
    const update = () =>
      setViewport({
        height: visual?.height ?? window.innerHeight,
        bottom: Math.max(
          0,
          window.innerHeight -
            (visual?.height ?? window.innerHeight) -
            (visual?.offsetTop ?? 0)
        ),
      })
    update()
    visual?.addEventListener("resize", update)
    visual?.addEventListener("scroll", update)
    window.addEventListener("resize", update)
    return () => {
      visual?.removeEventListener("resize", update)
      visual?.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [open])

  useEffect(() => {
    if (open && conversation.current)
      conversation.current.scrollTop = conversation.current.scrollHeight
  }, [messages, pending, error, open])

  function close() {
    setOpen(false)
    requestAnimationFrame(() => launcher.current?.focus())
  }

  async function send(event?: FormEvent, retry = false) {
    event?.preventDefault()
    if (busy.current) return
    const text = draft.trim()
    if (!retry && !text) return
    const next: ChatMessage[] = retry
      ? messages
      : [...messages, { role: "user", content: text }]
    if (next.at(-1)?.role !== "user") return
    busy.current = true
    setPending(true)
    setError("")
    setMessages(next)
    if (!retry) setDraft("")
    const abort = new AbortController()
    controller.current = abort
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: requestHistory(next) }),
        signal: abort.signal,
      })
      const data = await response.json()
      if (!response.ok)
        throw new Error(
          data.error || "No se pudo obtener una respuesta. Puedes reintentar."
        )
      if (!abort.signal.aborted)
        setMessages([...next, { role: "assistant", content: data.message }])
    } catch (failure) {
      if (!abort.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "No se pudo conectar. Puedes reintentar."
        )
    } finally {
      if (controller.current === abort) {
        busy.current = false
        setPending(false)
        controller.current = null
      }
    }
  }

  return (
    <>
      <Button
        ref={launcher}
        type="button"
        size="icon-lg"
        aria-label={`Abrir ${siteConfig.assistantName}`}
        aria-expanded={open}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        aria-controls="store-assistant"
        onClick={() => setOpen((value) => !value)}
        className={`fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 size-14 rounded-full shadow-lg sm:right-6 sm:bottom-6 [&_svg]:size-6 ${open ? "pointer-events-none opacity-0" : ""}`}
      >
        <Bot aria-hidden="true" />
      </Button>
      {open && (
        <section
          id="store-assistant"
          role="dialog"
          aria-labelledby="assistant-title"
          onKeyDown={(event) => {
            if (event.key === "Escape") close()
          }}
          style={
            viewport
              ? {
                  bottom: viewport.bottom + 12,
                  maxHeight: Math.max(160, viewport.height - 24),
                }
              : undefined
          }
          className="fixed right-3 bottom-3 z-50 flex h-[min(36rem,calc(100dvh-1.5rem))] w-[calc(100%-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-xl sm:right-6"
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-4 py-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-action text-white">
              <Bot aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="assistant-title" className="text-base font-semibold">
                {siteConfig.assistantName}
              </h2>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={close}
              aria-label="Cerrar asistente"
            >
              <X aria-hidden="true" />
            </Button>
          </header>
          <div
            ref={conversation}
            role="log"
            aria-label="Conversación"
            aria-live="polite"
            aria-relevant="additions text"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 text-sm"
          >
            <p className="mr-6 rounded-xl border border-border bg-surface p-3 leading-relaxed">
              {greeting}
            </p>
            {messages.map((message, index) => (
              <div
                key={index}
                className={
                  message.role === "user"
                    ? "ml-6 rounded-xl bg-action p-3 text-white"
                    : "mr-6 rounded-xl border border-border bg-surface p-3"
                }
              >
                <span className="sr-only">
                  {message.role === "user"
                    ? "Tú: "
                    : `${siteConfig.assistantName}: `}
                </span>
                <p className="leading-relaxed break-words whitespace-pre-wrap">
                  {message.role === "assistant"
                    ? assistantPlainText(message.content)
                    : message.content}
                </p>
              </div>
            ))}
            {pending && (
              <p
                role="status"
                className="flex items-center gap-2 text-muted-foreground"
              >
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
                Generando respuesta…
              </p>
            )}
            {error && (
              <div
                role="alert"
                className="space-y-2 rounded-lg border border-border bg-surface p-3"
              >
                <p>{error}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void send(undefined, true)}
                  disabled={pending}
                >
                  Reintentar
                </Button>
              </div>
            )}
          </div>
          <form
            onSubmit={(event) => void send(event)}
            className="shrink-0 border-t border-border bg-card p-3"
          >
            <label htmlFor="assistant-message" className="sr-only">
              Escribe tu consulta
            </label>
            <div className="flex items-end gap-2">
              <textarea
                ref={composer}
                id="assistant-message"
                rows={2}
                value={draft}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={pending || !!error}
                placeholder="Escribe tu consulta…"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    void send()
                  }
                }}
                className="min-h-12 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:text-sm"
              />
              <Button
                type="submit"
                size="icon-lg"
                className="size-11 shrink-0 rounded-xl"
                aria-label="Enviar mensaje"
                disabled={pending || !draft.trim() || !!error}
              >
                <Send aria-hidden="true" />
              </Button>
            </div>
            {error && (
              <button
                type="button"
                className="mt-2 text-xs text-primary underline"
                onClick={() => {
                  setMessages((current) => current.slice(0, -1))
                  setDraft(messages.at(-1)?.content ?? "")
                  setError("")
                }}
              >
                Editar consulta
              </button>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">
              Respuestas de IA. Verifica los datos en la tienda.
            </p>
          </form>
        </section>
      )}
    </>
  )
}
