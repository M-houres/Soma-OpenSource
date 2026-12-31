import { Crosshair, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { categoryPresentation, type SomaWorkflow, type WorkflowNode } from './workflow-contract'

export const WORKFLOW_STEP_DRAG_TYPE = 'application/x-soma-workflow-step'

export type WorkflowStepPayload = Readonly<{
  title: string
  description: string
  category: WorkflowNode['category']
}>

export type WorkflowSelection =
  Readonly<{ type: 'node'; id: string }> | Readonly<{ type: 'edge'; id: string }> | undefined

type Viewport = Readonly<{ x: number; y: number; scale: number }>

type CanvasPoint = Readonly<{ x: number; y: number }>

const NODE_WIDTH = 224
const NODE_HEIGHT = 92
const MIN_SCALE = 0.28
const MIN_FIT_SCALE = 0.72
const MAX_SCALE = 1.6

const edgePath = (from: WorkflowNode, to: WorkflowNode): string => {
  const startX = from.x + NODE_WIDTH / 2
  const startY = from.y + NODE_HEIGHT
  const endX = to.x + NODE_WIDTH / 2
  const endY = to.y
  const bend = Math.max(44, Math.abs(endY - startY) / 2)
  return `M ${startX} ${startY} C ${startX} ${startY + bend}, ${endX} ${endY - bend}, ${endX} ${endY}`
}

const workflowBounds = (
  workflow: SomaWorkflow
): { x: number; y: number; width: number; height: number } => {
  if (workflow.nodes.length === 0) return { x: 0, y: 0, width: 760, height: 520 }
  const minX = Math.min(...workflow.nodes.map((node) => node.x))
  const minY = Math.min(...workflow.nodes.map((node) => node.y))
  const maxX = Math.max(...workflow.nodes.map((node) => node.x + NODE_WIDTH))
  const maxY = Math.max(...workflow.nodes.map((node) => node.y + NODE_HEIGHT))
  return {
    x: minX - 72,
    y: minY - 64,
    width: maxX - minX + 144,
    height: maxY - minY + 128
  }
}

export const WorkflowCanvas = ({
  workflow,
  selection,
  onSelectionChange,
  onMoveNode,
  onConnect,
  onDropStep,
  onRequestNodeDetails,
  moduleTitles
}: {
  workflow: SomaWorkflow
  selection: WorkflowSelection
  onSelectionChange: (selection: WorkflowSelection) => void
  onMoveNode: (nodeId: string, x: number, y: number) => void
  onConnect: (from: string, to: string) => boolean
  onDropStep: (payload: WorkflowStepPayload, point: CanvasPoint) => void
  onRequestNodeDetails: (nodeId: string) => void
  moduleTitles?: ReadonlyMap<string, string>
}): React.JSX.Element => {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const workflowRef = useRef(workflow)
  const [viewport, setViewport] = useState<Viewport>({ x: 40, y: 40, scale: 1 })
  const [linking, setLinking] = useState<
    Readonly<{ from: string; point: CanvasPoint }> | undefined
  >()
  const [dragKind, setDragKind] = useState<'pan' | 'node' | undefined>()
  const dragRef = useRef<
    | {
        kind: 'pan'
        pointerId: number
        startClientX: number
        startClientY: number
        startViewX: number
        startViewY: number
      }
    | {
        kind: 'node'
        pointerId: number
        nodeId: string
        startClientX: number
        startClientY: number
        startX: number
        startY: number
      }
    | undefined
  >(undefined)

  const nodeById = useMemo(
    () => new Map(workflow.nodes.map((node) => [node.id, node])),
    [workflow.nodes]
  )
  useEffect(() => {
    workflowRef.current = workflow
  }, [workflow])

  const toCanvasPoint = useCallback(
    (clientX: number, clientY: number): CanvasPoint => {
      const rect = containerRef.current?.getBoundingClientRect()
      return {
        x: (clientX - (rect?.left ?? 0) - viewport.x) / viewport.scale,
        y: (clientY - (rect?.top ?? 0) - viewport.y) / viewport.scale
      }
    },
    [viewport]
  )

  const fit = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    const bounds = workflowBounds(workflowRef.current)
    const padding = 36
    const scale = Math.max(
      MIN_FIT_SCALE,
      Math.min(
        MAX_SCALE,
        (rect.width - padding * 2) / bounds.width,
        (rect.height - padding * 2) / bounds.height
      )
    )
    setViewport({
      scale,
      x: (rect.width - bounds.width * scale) / 2 - bounds.x * scale,
      y: (rect.height - bounds.height * scale) / 2 - bounds.y * scale
    })
  }, [])

  useEffect(() => {
    let secondFrame = 0
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(fit)
    })
    return () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
    }
  }, [fit, workflow.id])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = container.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const pointerY = event.clientY - rect.top
      setViewport((current) => {
        const nextScale = Math.max(
          MIN_SCALE,
          Math.min(MAX_SCALE, current.scale * Math.exp(-event.deltaY * 0.0015))
        )
        const ratio = nextScale / current.scale
        return {
          scale: nextScale,
          x: pointerX - (pointerX - current.x) * ratio,
          y: pointerY - (pointerY - current.y) * ratio
        }
      })
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const onPointerMove = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (drag?.pointerId === event.pointerId) {
        if (drag.kind === 'pan') {
          setViewport((current) => ({
            ...current,
            x: drag.startViewX + event.clientX - drag.startClientX,
            y: drag.startViewY + event.clientY - drag.startClientY
          }))
        } else {
          onMoveNode(
            drag.nodeId,
            drag.startX + (event.clientX - drag.startClientX) / viewport.scale,
            drag.startY + (event.clientY - drag.startClientY) / viewport.scale
          )
        }
      }
      if (linking) {
        setLinking((current) =>
          current ? { ...current, point: toCanvasPoint(event.clientX, event.clientY) } : current
        )
      }
    }
    const stop = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (drag?.pointerId === event.pointerId) {
        dragRef.current = undefined
        setDragKind(undefined)
      }
      if (linking) {
        const target = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLElement>('[data-workflow-node-id]')
        const targetId = target?.dataset.workflowNodeId
        if (targetId && targetId !== linking.from) onConnect(linking.from, targetId)
        setLinking(undefined)
      }
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
  }, [linking, onConnect, onMoveNode, toCanvasPoint, viewport.scale])

  const startPan = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('[data-workflow-node-id],[data-workflow-edge-id],button')) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      kind: 'pan',
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startViewX: viewport.x,
      startViewY: viewport.y
    }
    setDragKind('pan')
    onSelectionChange(undefined)
  }

  const startNodeDrag = (event: React.PointerEvent<HTMLDivElement>, node: WorkflowNode): void => {
    if (event.button !== 0) return
    event.stopPropagation()
    onSelectionChange({ type: 'node', id: node.id })
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      kind: 'node',
      pointerId: event.pointerId,
      nodeId: node.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: node.x,
      startY: node.y
    }
    setDragKind('node')
  }

  const startLink = (event: React.PointerEvent<HTMLButtonElement>, nodeId: string): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    setLinking({ from: nodeId, point: toCanvasPoint(event.clientX, event.clientY) })
  }

  const selectedEdgeId = selection?.type === 'edge' ? selection.id : undefined
  const selectedNodeId = selection?.type === 'node' ? selection.id : undefined

  return (
    <div className="relative min-h-[480px] flex-1 overflow-hidden rounded-2xl border border-border-300/80 bg-bg-10">
      <div
        ref={containerRef}
        role="application"
        aria-label={t('Workflow editor canvas')}
        onPointerDown={startPan}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes(WORKFLOW_STEP_DRAG_TYPE)) {
            event.preventDefault()
            event.dataTransfer.dropEffect = 'copy'
          }
        }}
        onDrop={(event) => {
          const raw = event.dataTransfer.getData(WORKFLOW_STEP_DRAG_TYPE)
          if (!raw) return
          event.preventDefault()
          try {
            const payload = JSON.parse(raw) as WorkflowStepPayload
            onDropStep(payload, toCanvasPoint(event.clientX, event.clientY))
          } catch {
            // Ignore malformed drags from outside the workflow editor.
          }
        }}
        className={cn(
          'absolute inset-0 touch-none select-none overflow-hidden',
          dragKind === 'pan' ? 'cursor-grabbing' : 'cursor-grab'
        )}
        style={{
          backgroundImage:
            'radial-gradient(circle, color-mix(in oklab, var(--color-text-300) 26%, transparent) 1px, transparent 1px)',
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          backgroundSize: `${24 * viewport.scale}px ${24 * viewport.scale}px`
        }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`
          }}
        >
          <svg
            width="6000"
            height="6000"
            className="pointer-events-none absolute left-0 top-0 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="soma-workflow-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" className="fill-border-300" />
              </marker>
              <marker
                id="soma-workflow-arrow-selected"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" className="fill-primary" />
              </marker>
            </defs>
            {workflow.edges.map((edge) => {
              const from = nodeById.get(edge.from)
              const to = nodeById.get(edge.to)
              if (!from || !to) return null
              const selected = selectedEdgeId === edge.id
              return (
                <g key={edge.id}>
                  <path
                    d={edgePath(from, to)}
                    fill="none"
                    strokeWidth={12}
                    className="pointer-events-auto cursor-pointer stroke-transparent"
                    data-workflow-edge-id={edge.id}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      onSelectionChange({ type: 'edge', id: edge.id })
                    }}
                  />
                  <path
                    d={edgePath(from, to)}
                    fill="none"
                    strokeWidth={selected ? 2.75 : 2}
                    markerEnd={`url(#soma-workflow-arrow${selected ? '-selected' : ''})`}
                    className={selected ? 'stroke-primary' : 'stroke-text-300/65'}
                  />
                </g>
              )
            })}
            {linking && nodeById.get(linking.from) ? (
              <path
                d={edgePath(nodeById.get(linking.from)!, {
                  id: 'link-preview',
                  title: '',
                  description: '',
                  category: 'analysis',
                  x: linking.point.x - NODE_WIDTH / 2,
                  y: linking.point.y
                })}
                fill="none"
                strokeWidth={2}
                strokeDasharray="7 6"
                className="stroke-primary"
              />
            ) : null}
          </svg>

          {workflow.nodes.map((node, nodeIndex) => {
            const category = categoryPresentation(node.category)
            const selected = selectedNodeId === node.id
            const linkedModuleTitle =
              node.module === undefined
                ? undefined
                : (moduleTitles?.get(`${node.module.kind}:${node.module.id}`) ??
                  t(node.module.kind === 'connector' ? 'Data connector' : 'Research method'))
            return (
              <div
                key={node.id}
                data-workflow-node-id={node.id}
                role="group"
                tabIndex={0}
                aria-label={`${node.title || t('Untitled step')} · ${t(category.label)}`}
                className={cn(
                  'group absolute overflow-visible rounded-xl border bg-bg-000/95 text-left shadow-[0_8px_24px_-18px_color-mix(in_oklab,var(--color-text-000)_55%,transparent)] backdrop-blur transition-[box-shadow,border-color,transform] hover:-translate-y-px',
                  category.accentClass,
                  selected ? 'border-primary ring-2 ring-primary/20' : 'hover:border-text-300/80',
                  'outline-none focus-visible:ring-2 focus-visible:ring-ring'
                )}
                style={{
                  left: node.x,
                  top: node.y,
                  width: NODE_WIDTH,
                  minHeight: NODE_HEIGHT
                }}
                onPointerDown={(event) => startNodeDrag(event, node)}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  onRequestNodeDetails(node.id)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  onSelectionChange({ type: 'node', id: node.id })
                  onRequestNodeDetails(node.id)
                }}
              >
                <span
                  aria-hidden="true"
                  className="absolute -top-2 left-1/2 z-10 size-2.5 -translate-x-1/2 rounded-full border-2 border-bg-000 bg-text-300/70"
                />
                <button
                  type="button"
                  aria-label={t('Connect from {{name}}', { name: node.title })}
                  title={t('Drag to another step to connect')}
                  onPointerDown={(event) => startLink(event, node.id)}
                  className="absolute -bottom-2.5 left-1/2 z-10 size-5 -translate-x-1/2 rounded-full border-2 border-bg-000 bg-primary shadow-sm outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex min-h-[90px] flex-col px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'w-fit rounded-full px-2 py-0.5 text-xs font-semibold',
                        category.softClass
                      )}
                    >
                      {t(category.label)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span
                        title={
                          node.input?.trim() && node.output?.trim() && node.qualityCheck?.trim()
                            ? t('Step contract complete')
                            : t('Step contract incomplete')
                        }
                        className={cn(
                          'size-1.5 rounded-full',
                          node.input?.trim() && node.output?.trim() && node.qualityCheck?.trim()
                            ? 'bg-primary'
                            : 'bg-amber-500'
                        )}
                      />
                      <span className="text-xs font-medium tabular-nums text-text-300/70">
                        {String(nodeIndex + 1).padStart(2, '0')}
                      </span>
                    </span>
                  </div>
                  <strong className="mt-1.5 line-clamp-2 text-[13.5px] font-semibold leading-[1.35] text-text-000">
                    {node.title || t('Untitled step')}
                  </strong>
                  {linkedModuleTitle && linkedModuleTitle.trim() !== node.title.trim() ? (
                    <span className="mt-1 line-clamp-1 text-xs text-text-300">
                      {linkedModuleTitle}
                    </span>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {workflow.nodes.length > 0 ? (
        <div className="pointer-events-none absolute left-3 top-3 flex max-w-[calc(100%-100px)] flex-wrap gap-1.5 rounded-xl border border-border-300/70 bg-bg-000/90 px-2 py-1.5 shadow-sm backdrop-blur">
          {(['input', 'prep', 'analysis', 'validation', 'output'] as const).map((category) => {
            const presentation = categoryPresentation(category)
            return (
              <span
                key={category}
                className="inline-flex items-center gap-1 text-xs font-medium text-text-300"
              >
                <span
                  className={cn('size-1.5 rounded-full', presentation.softClass.split(' ')[0])}
                />
                {t(presentation.label)}
              </span>
            )
          })}
        </div>
      ) : null}

      {workflow.nodes.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-8 text-center">
          <div className="max-w-[320px]">
            <p className="text-sm font-semibold text-text-000">{t('Build the first step')}</p>
            <p className="mt-1.5 text-xs leading-5 text-text-300">
              {t(
                'Choose a research step from the left, or add a blank step and connect it to the next stage.'
              )}
            </p>
          </div>
        </div>
      ) : null}

      <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl border border-border-300/80 bg-bg-000/95 p-1 shadow-sm backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('Fit workflow to view')}
          title={t('Fit workflow to view')}
          onClick={fit}
        >
          <Crosshair className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('Zoom out')}
          title={t('Zoom out')}
          onClick={() =>
            setViewport((current) => ({
              ...current,
              scale: Math.max(MIN_SCALE, current.scale / 1.18)
            }))
          }
        >
          <Minus className="size-3.5" aria-hidden="true" />
        </Button>
        <span className="w-11 text-center text-xs tabular-nums text-text-300">
          {Math.round(viewport.scale * 100)}%
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('Zoom in')}
          title={t('Zoom in')}
          onClick={() =>
            setViewport((current) => ({
              ...current,
              scale: Math.min(MAX_SCALE, current.scale * 1.18)
            }))
          }
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
