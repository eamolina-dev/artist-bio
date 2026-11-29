'use client'

import React from 'react'
import { Database } from '@/types/supabase'
import { normalizeUrl } from '@/lib/platforms'

type CustomLink = Database['public']['Tables']['custom_links']['Row']
type Release = Database['public']['Tables']['releases']['Row']

interface LinksManagerProps {
  linkTitle: string
  setLinkTitle: (val: string) => void
  linkUrl: string
  setLinkUrl: (val: string) => void
  customLinks: CustomLink[]
  releases: Release[]
  onSubmit: (e: React.FormEvent) => void
  onDelete: (id: string) => void
}

export function LinksManager({
  linkTitle,
  setLinkTitle,
  linkUrl,
  setLinkUrl,
  customLinks,
  releases,
  onSubmit,
  onDelete,
}: LinksManagerProps) {
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const normalizedUrl = normalizeUrl(linkUrl)
    const releaseUrls = releases.flatMap((release) => [
      release.spotify_url,
      release.youtube_url,
      release.apple_url,
      release.soundcloud_url,
      release.bandcamp_url,
      release.beatport_url,
    ])
    const existingReleaseUrl = releaseUrls
      .filter((url): url is string => Boolean(url))
      .some((url) => normalizeUrl(url) === normalizedUrl)
    if (existingReleaseUrl) {
      alert('This URL is already used in another release')
      return
    }
    if (customLinks.some((link) => normalizeUrl(link.url) === normalizedUrl)) {
      alert('This URL is already used in another link')
      return
    }
    onSubmit(e)
  }

  return (
    <div className="space-y-8 font-mono text-sm">
      <form onSubmit={handleSubmit} className="space-y-4 border-b border-[#2a2d34] pb-6">
        <h2 className="text-xs text-[#a0a0a0] font-bold uppercase tracking-wider mb-2">Add custom link</h2>
        <div>
          <label className="block text-xs text-[#a0a0a0] mb-1">Button label</label>
          <input
            type="text"
            placeholder="e.g. Pre-save my new single"
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            className="w-full bg-[#1a1b1f] border border-[#2a2d34] rounded px-3 py-2 text-white focus:outline-none focus:border-white"
          />
        </div>
        <div>
          <label className="block text-xs text-[#a0a0a0] mb-1">Destination URL</label>
          <input
            type="url"
            placeholder="https://..."
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            className="w-full bg-[#1a1b1f] border border-[#2a2d34] rounded px-3 py-2 text-white focus:outline-none focus:border-white"
          />
        </div>
        <button
          type="submit"
          className="w-full bg-white text-black font-bold py-2.5 rounded mt-2 hover:bg-[#d0d0d0] transition"
        >
          Add link
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-xs text-[#a0a0a0] font-bold uppercase tracking-wider">Your links</h2>
        {customLinks.length === 0 ? (
          <p className="text-xs text-[#666]">No links added yet.</p>
        ) : (
          customLinks.map((link) => (
            <div key={link.id} className="flex items-center justify-between bg-[#1a1b1f] border border-[#2a2d34] p-3 rounded">
              <div className="overflow-hidden pr-2">
                <p className="font-bold text-white text-xs truncate">{link.label}</p>
                <a href={link.url} target="_blank" className="text-[10px] text-[#a0a0a0] hover:underline truncate block">
                  {link.url}
                </a>
              </div>
              <button
                onClick={() => onDelete(link.id)}
                className="text-xs text-red-400 hover:text-red-300 px-2 py-1 border border-red-900/40 rounded bg-red-950/20 shrink-0"
              >
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
