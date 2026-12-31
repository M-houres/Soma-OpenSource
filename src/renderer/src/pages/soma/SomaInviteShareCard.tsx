import { Copy, Download, Link2, LoaderCircle, QrCode } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QRCodeCanvas } from 'qrcode.react'

import { Button } from '@/components/ui/button'

import type { SomaCommerceInviteCode } from '../../../../shared/soma-commerce'
import { canvasToPngBlob, drawWrappedText } from './soma-share-poster'

export const SomaInviteShareCard = ({
  invite,
  onShared
}: {
  invite: SomaCommerceInviteCode
  onShared?: (channel: 'link' | 'text' | 'poster') => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const qrRef = useRef<HTMLCanvasElement | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string>()
  const [failed, setFailed] = useState(false)

  const showMessage = (next: string, isFailure = false): void => {
    setMessage(next)
    setFailed(isFailure)
  }

  const copyLink = async (): Promise<void> => {
    const value = invite.inviteUrl ?? invite.code
    if (!navigator.clipboard?.writeText) {
      showMessage(
        t('Clipboard access is unavailable. Select and copy the invite text manually.'),
        true
      )
      return
    }
    try {
      await navigator.clipboard.writeText(value)
      showMessage(t('Invite link copied.'))
      onShared?.('link')
    } catch {
      showMessage(t('Could not copy the invite link.'), true)
    }
  }

  const copyShareText = async (): Promise<void> => {
    if (!navigator.clipboard?.writeText) {
      showMessage(
        t('Clipboard access is unavailable. Select and copy the invite text manually.'),
        true
      )
      return
    }
    try {
      await navigator.clipboard.writeText(invite.shareText)
      showMessage(t('Invite text copied.'))
      onShared?.('text')
    } catch {
      showMessage(t('Could not copy the invite text.'), true)
    }
  }

  const downloadPoster = async (): Promise<void> => {
    if (!invite.inviteUrl || !qrRef.current) return
    setSaving(true)
    setMessage(undefined)
    setFailed(false)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1440
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas is unavailable')

      const background = context.createLinearGradient(0, 0, 1080, 1440)
      background.addColorStop(0, '#092824')
      background.addColorStop(0.55, '#103a33')
      background.addColorStop(1, '#071b19')
      context.fillStyle = background
      context.fillRect(0, 0, 1080, 1440)

      context.fillStyle = 'rgba(174, 255, 219, 0.12)'
      context.beginPath()
      context.arc(910, 180, 250, 0, Math.PI * 2)
      context.fill()

      context.fillStyle = '#b8f5d8'
      context.font = '700 34px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText('SOMA', 82, 104)
      context.font = '500 22px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillStyle = 'rgba(232, 255, 246, 0.68)'
      context.fillText(t('Invitation to better research'), 82, 140)

      context.fillStyle = '#f5fff9'
      context.font = '700 68px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(context, t('Bring a colleague into Soma'), 82, 290, 890, 92)
      context.font = '400 29px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillStyle = 'rgba(232, 255, 246, 0.76)'
      drawWrappedText(
        context,
        t('Download Soma, sign in with a phone number, then enter the invite code in Account.'),
        82,
        420,
        890,
        45
      )

      context.fillStyle = '#e7f7ef'
      context.beginPath()
      context.roundRect(82, 548, 916, 210, 34)
      context.fill()
      context.fillStyle = '#15362f'
      context.font = '700 42px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText(
        t('New user: +{{points}} points', { points: invite.inviteeRewardPoints }),
        130,
        628
      )
      context.font = '500 31px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillStyle = '#4b6b62'
      context.fillText(
        t('Inviter: +{{points}} points', { points: invite.inviterRewardPoints }),
        130,
        690
      )

      context.fillStyle = '#ffffff'
      context.beginPath()
      context.roundRect(82, 820, 390, 390, 30)
      context.fill()
      context.drawImage(qrRef.current, 122, 860, 310, 310)

      context.fillStyle = '#b8f5d8'
      context.font = '600 25px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText(t('INVITE CODE'), 550, 892)
      context.fillStyle = '#ffffff'
      context.font = '700 58px ui-monospace, "Cascadia Mono", monospace'
      context.fillText(invite.code, 550, 970)
      context.fillStyle = 'rgba(232, 255, 246, 0.72)'
      context.font = '400 24px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(context, t('Scan the QR code or open the invite link.'), 550, 1035, 430, 38)

      context.strokeStyle = 'rgba(184, 245, 216, 0.28)'
      context.lineWidth = 2
      context.beginPath()
      context.moveTo(82, 1278)
      context.lineTo(998, 1278)
      context.stroke()
      context.fillStyle = 'rgba(232, 255, 246, 0.62)'
      context.font = '400 22px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(context, invite.inviteUrl, 82, 1332, 900, 34)

      const blob = await canvasToPngBlob(canvas)
      const result = await window.api.saveBlobFile({
        suggestedName: `soma-invite-${invite.code}.png`,
        mimeType: 'image/png',
        data: await blob.arrayBuffer()
      })
      showMessage(
        result.saved
          ? t('Invite poster saved.')
          : t('Poster download cancelled; no file was written.')
      )
      if (result.saved) onShared?.('poster')
    } catch (error) {
      showMessage(
        error instanceof Error && /[\u3400-\u9fff]/u.test(error.message)
          ? error.message
          : t('Could not create the invite poster. Please try again.'),
        true
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3"
      data-testid="soma-invite-share"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-text-000">
            <QrCode className="size-3.5 text-primary" aria-hidden="true" />
            {t('Share your invite')}
          </p>
          <p className="mt-1 text-xs leading-5 text-text-300">
            {t(
              'Friends can scan the QR code or open the invite link, then enter your code after signing in.'
            )}
          </p>
        </div>
        <div className="rounded-lg bg-white p-1.5 shadow-sm">
          <QRCodeCanvas
            ref={qrRef}
            value={invite.inviteUrl ?? invite.code}
            size={76}
            marginSize={1}
            level="M"
            aria-label={t('Invite QR code')}
          />
        </div>
      </div>
      {invite.inviteUrl ? (
        <p className="mt-2 break-all rounded bg-bg-000 px-2 py-1 text-xs text-text-200">
          {invite.inviteUrl}
        </p>
      ) : (
        <p className="mt-2 rounded border border-amber-500/30 bg-amber-500/5 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">
          {t('The public site address is not configured, so only the invite code can be shared.')}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button variant="outline" size="xs" onClick={() => void copyLink()}>
          <Link2 className="size-3" aria-hidden="true" />
          {t('Copy invite link')}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={!invite.inviteUrl || saving}
          onClick={() => void downloadPoster()}
        >
          {saving ? (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-3" aria-hidden="true" />
          )}
          {t('Download poster')}
        </Button>
        <Button variant="ghost" size="xs" onClick={() => void copyShareText()}>
          <Copy className="size-3" aria-hidden="true" />
          {t('Copy share text')}
        </Button>
      </div>
      {message ? (
        <p
          className={`mt-2 text-xs ${failed ? 'text-destructive' : 'text-text-300'}`}
          role="status"
        >
          {message}
        </p>
      ) : null}
    </div>
  )
}
