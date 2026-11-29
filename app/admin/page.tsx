'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/supabase'
import { ProfileForm } from '@/components/admin/ProfileForm'
import { ReleasesManager } from '@/components/admin/ReleasesManager'
import { LinksManager } from '@/components/admin/LinksManager'
import { SocialsManager } from '@/components/admin/SocialsManager'
import { useRouter } from 'next/navigation'
import { sortReleases } from '@/lib/utils'
import {
  EMPTY_RELEASE_URLS,
  isUrlFromDomains,
  normalizeUrl,
  RELEASE_PLATFORMS,
  SOCIAL_PLATFORMS,
  type ReleaseUrls,
  type ReleasePlatformField,
} from '@/lib/platforms'

async function getOembedCoverUrl(url: string | null) {
  if (!url) return null

  try {
    const response = await fetch('/api/oembed-cover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    if (!response.ok) return null

    const data: { thumbnail_url?: unknown } = await response.json()
    return typeof data.thumbnail_url === 'string' ? data.thumbnail_url : null
  } catch (error) {
    console.warn('Could not fetch release artwork:', error)
    return null
  }
}

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<'profile' | 'releases' | 'links' | 'socials'>('profile')
  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState<string | null>(null)
  const [profile, setProfile] = useState<Database['public']['Tables']['profiles']['Row'] | null>(null)
  const [linkCopied, setLinkCopied] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  // Estados Releases
  const [releaseTitle, setReleaseTitle] = useState('')
  const [releaseType, setReleaseType] = useState('single')
  // const [releaseYear, setReleaseYear] = useState('2026')
  const [releaseDate, setReleaseDate] = useState('')
  const [releaseUrls, setReleaseUrls] = useState<ReleaseUrls>(EMPTY_RELEASE_URLS)
  const [coverUrl, setCoverUrl] = useState('')
  const [isUpcoming, setIsUpcoming] = useState(false)
  const [releases, setReleases] = useState<Database['public']['Tables']['releases']['Row'][]>([])
  const [editingId, setEditingId] = useState<string | null>(null)

  // Estados Links
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [customLinks, setCustomLinks] = useState<Database['public']['Tables']['custom_links']['Row'][]>([])

  // Estados Socials
  const [platform, setPlatform] = useState('instagram')
  const [socialUrl, setSocialUrl] = useState('')
  const [socials, setSocials] = useState<Database['public']['Tables']['socials']['Row'][]>([])

  const router = useRouter()

  const loadAdminData = useCallback(async (currentUserId: string) => {
    setLoading(true)

    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', currentUserId)
      .maybeSingle()

    if (profileData) {
      setProfile(profileData)

      // Load releases
      const { data: releasesData } = await supabase
        .from('releases')
        .select('*')
        .eq('profile_id', profileData.id)
        .order('created_at', { ascending: false })

      if (releasesData) setReleases(sortReleases(releasesData))

      // Load custom links
      const { data: linksData } = await supabase
        .from('custom_links')
        .select('*')
        .eq('profile_id', profileData.id)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (linksData) setCustomLinks(linksData)

      // Load social profiles
      const { data: socialsData } = await supabase
        .from('socials')
        .select('*')
        .eq('profile_id', profileData.id)
        .order('order_index', { ascending: true })

      if (socialsData) setSocials(socialsData)
    } else {
      setProfile(null)
    }
    setLoading(false)
  }, [])

  const refreshAdminData = useCallback(() => {
    if (userId) {
      void loadAdminData(userId)
    }
  }, [loadAdminData, userId])

  async function hasDuplicateProfileUrl(urls: string[]) {
    if (!profile || urls.length === 0) return false

    const { data: profileLinks, error } = await supabase
      .from('custom_links')
      .select('url')
      .eq('profile_id', profile.id)

    if (error) throw error

    const existingUrls = [
      ...profileLinks.map((link) => link.url),
      ...releases.flatMap((release) =>
        RELEASE_PLATFORMS.map(({ field }) => release[field]),
      ),
    ].filter((url): url is string => Boolean(url))
    const normalizedExistingUrls = new Set(existingUrls.map(normalizeUrl))
    return urls.some((url) => normalizedExistingUrls.has(normalizeUrl(url)))
  }

  function hasDuplicateReleaseUrl(urls: string[], excludeReleaseId?: string) {
    if (urls.length === 0) return false
    const normalizedExistingUrls = new Set(
      releases
        .filter((release) => release.id !== excludeReleaseId)
        .flatMap((release) => RELEASE_PLATFORMS.map(({ field }) => release[field]))
        .filter((url): url is string => Boolean(url))
        .map(normalizeUrl),
    )
    return urls.some((url) => normalizedExistingUrls.has(normalizeUrl(url)))
  }

  useEffect(() => {
    let cancelled = false

    async function checkAuthAndLoad() {
      setLoggingOut(false)
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/admin/login')
        return
      }
      if (cancelled) return

      setUserId(session.user.id)
      void loadAdminData(session.user.id)
    }

    void checkAuthAndLoad()
    return () => {
      cancelled = true
    }
  }, [loadAdminData, router])

  async function handleCopyLink() {
    if (!profile) return

    try {
      await navigator.clipboard.writeText(`${window.location.origin}/${profile.slug}`)
      setLinkCopied(true)
      window.setTimeout(() => setLinkCopied(false), 2000)
    } catch {
      window.alert('Could not copy the link.')
    }
  }

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await supabase.auth.signOut()
    } catch (err) {
      console.error('Error signing out:', err)
    } finally {
      setUserId(null)
      setProfile(null)
      router.replace('/admin/login')
      router.refresh()
    }
  }

  // --- Handlers Releases ---
  function resetReleaseForm() {
    setReleaseTitle('')
    setReleaseType('single')
    setReleaseDate('')
    setReleaseUrls(EMPTY_RELEASE_URLS)
    setCoverUrl('')
    setIsUpcoming(false)
    setEditingId(null)
  }

  function handleEditRelease(release: Database['public']['Tables']['releases']['Row']) {
    setReleaseTitle(release.title)
    setReleaseType(release.type ?? 'single')
    setReleaseDate(release.release_date ?? (release.year ? `${release.year}-01-01` : ''))
    setReleaseUrls({
      spotify_url: release.spotify_url ?? '',
      youtube_url: release.youtube_url ?? '',
      apple_url: release.apple_url ?? '',
      soundcloud_url: release.soundcloud_url ?? '',
      bandcamp_url: release.bandcamp_url ?? '',
      beatport_url: release.beatport_url ?? '',
    })
    setCoverUrl(release.cover_url ?? '')
    setIsUpcoming(release.is_upcoming)
    setEditingId(release.id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSaveRelease(e: React.FormEvent) {
    e.preventDefault()
    if (!profile) return
    if (!releaseTitle.trim()) return alert('A release title is required.')
    if (!isUpcoming && !releaseDate) return alert('Release date is required.')
    if (isUpcoming && releaseDate) {
      const today = new Date().toISOString().split('T')[0]
      if (releaseDate < today) {
        return alert('Upcoming releases cannot have a past release date')
      }
    }

    const urls = isUpcoming
      ? []
      : RELEASE_PLATFORMS
          .map(({ field }) => ({ field, url: releaseUrls[field].trim() }))
          .filter(({ url }) => url)

    if (!isUpcoming && urls.length === 0) {
      return alert('Add at least one platform URL or mark this as an upcoming release.')
    }

    for (const { field, url } of urls) {
      const releasePlatform = RELEASE_PLATFORMS.find((item) => item.field === field)
      if (releasePlatform && !isUrlFromDomains(url, releasePlatform.domains)) {
        return alert(`${releasePlatform.label} URL must belong to ${releasePlatform.domains.join(' or ')}.`)
      }
    }

    const normalizedUrls = urls.map(({ url }) => normalizeUrl(url))
    if (new Set(normalizedUrls).size !== normalizedUrls.length) {
      const duplicateEntry = urls.find(({ url }, index) =>
        normalizedUrls.indexOf(normalizeUrl(url)) !== index,
      )
      const duplicatePlatform = duplicateEntry
        ? RELEASE_PLATFORMS.find(({ field }) => field === duplicateEntry.field)
        : undefined
      return alert(duplicatePlatform
        ? `${duplicatePlatform.label}: This URL is already used in another field in this release`
        : 'This URL is already used in another release')
    }

    try {
      if (hasDuplicateReleaseUrl(urls.map(({ url }) => url), editingId ?? undefined)) {
        return alert('This URL is already used in another release')
      }

      const spotifyUrl = isUpcoming ? null : releaseUrls.spotify_url.trim() || null
      const youtubeUrl = isUpcoming ? null : releaseUrls.youtube_url.trim() || null
      const manualCoverUrl = coverUrl.trim()
      const resolvedCoverUrl = manualCoverUrl || (
        isUpcoming
          ? null
          : await getOembedCoverUrl(spotifyUrl) ?? await getOembedCoverUrl(youtubeUrl)
      )
      const releaseFields = {
        title: releaseTitle.trim(),
        type: releaseType,
        year: releaseDate.slice(0, 4),
        release_date: releaseDate,
        spotify_url: spotifyUrl,
        youtube_url: youtubeUrl,
        apple_url: isUpcoming ? null : releaseUrls.apple_url.trim() || null,
        soundcloud_url: isUpcoming ? null : releaseUrls.soundcloud_url.trim() || null,
        bandcamp_url: isUpcoming ? null : releaseUrls.bandcamp_url.trim() || null,
        beatport_url: isUpcoming ? null : releaseUrls.beatport_url.trim() || null,
        cover_url: resolvedCoverUrl,
        is_upcoming: isUpcoming,
      }

      if (editingId) {
        const { data, error } = await supabase
          .from('releases')
          .update(releaseFields)
          .eq('profile_id', profile.id)
          .eq('id', editingId)
          .select('*')
          .single()

        if (error) throw error
        setReleases((currentReleases) =>
          sortReleases(currentReleases.map((release) => release.id === editingId ? data : release)),
        )
        alert('Release updated.')
      } else {
        const { error } = await supabase.from('releases').insert([
          {
            profile_id: profile.id,
            ...releaseFields,
            is_featured: false,
          },
        ])
        if (error) throw error
        alert('Release added.')
        refreshAdminData()
      }
      resetReleaseForm()
    } catch (err) {
      console.error(err)
      alert(editingId ? 'Could not update release.' : 'Could not add release.')
    }
  }

  async function handleToggleFeaturedRelease(id: string, isFeatured: boolean) {
    if (!profile) return

    try {
      if (isFeatured) {
        const { error: clearError } = await supabase
          .from('releases')
          .update({ is_featured: false })
          .eq('profile_id', profile.id)
          .neq('id', id)

        if (clearError) throw clearError
      }

      const { error } = await supabase
        .from('releases')
        .update({ is_featured: isFeatured })
        .eq('profile_id', profile.id)
        .eq('id', id)

      if (error) throw error

      setReleases((currentReleases) =>
        currentReleases.map((release) => ({
          ...release,
          is_featured:
            release.id === id
              ? isFeatured
              : isFeatured
                ? false
                : release.is_featured,
        })),
      )
    } catch (err) {
      console.error(err)
      alert('Could not update the featured release.')
    }
  }

  async function handleToggleReleaseActive(id: string, isActive: boolean) {
    if (!profile) return
    if (!isActive && !confirm('Hide this release?')) return

    const { error } = await supabase
      .from('releases')
      .update({ is_active: isActive })
      .eq('profile_id', profile.id)
      .eq('id', id)

    if (error) {
      console.error(error)
      alert(isActive ? 'Could not show the release.' : 'Could not hide the release.')
    } else {
      setReleases((currentReleases) =>
        currentReleases.map((release) =>
          release.id === id ? { ...release, is_active: isActive } : release,
        ),
      )
    }
  }

  async function handleDeleteRelease(id: string) {
    if (!profile || !confirm('Delete this release permanently?')) return

    try {
      const { data, error } = await supabase
        .from('releases')
        .delete()
        .eq('profile_id', profile.id)
        .eq('id', id)
        .select('id')
        .maybeSingle()

      if (error) throw error
      if (!data) throw new Error('Release was not deleted.')

      setReleases((currentReleases) => currentReleases.filter((release) => release.id !== id))
    } catch (err) {
      console.error(err)
      alert('Could not delete the release.')
    }
  }

  // --- Handlers Links ---
  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault()
    if (!profile) return
    if (!linkTitle.trim() || !linkUrl.trim()) return alert('A title and URL are required.')
    try {
      if (await hasDuplicateProfileUrl([linkUrl])) {
        return alert('This URL has already been added to your links or releases.')
      }

      const { error } = await supabase.from('custom_links').insert([
        {
          profile_id: profile.id,
          label: linkTitle.trim(),
          url: linkUrl.trim(),
        },
      ])
      if (error) throw error
      alert('Link created.')
      setLinkTitle('')
      setLinkUrl('')
      refreshAdminData()
    } catch (err) {
      console.error(err)
      alert('Could not add link.')
    }
  }

  async function handleDeleteLink(id: string) {
    if (!confirm('Delete this link?')) return

    const { error } = await supabase
      .from('custom_links')
      .delete()
      .eq('id', id)

    if (error) {
      console.error(error)
      alert('Could not delete the link.')
    } else {
      setCustomLinks(customLinks.filter((l) => l.id !== id))
    }
  }

  // --- Handlers Socials ---
  async function handleAddSocial(e: React.FormEvent) {
    e.preventDefault()
    if (!profile) return
    if (!socialUrl.trim()) return alert('A social profile URL is required.')
    if (socials.some((social) => social.platform.trim().toLowerCase() === platform)) {
      return alert('This social platform has already been added.')
    }
    const socialPlatform = SOCIAL_PLATFORMS.find((item) => item.id === platform)
    if (!socialPlatform || !isUrlFromDomains(socialUrl, socialPlatform.domains)) {
      return alert(`Enter a valid ${socialPlatform?.label ?? 'social'} profile URL.`)
    }

    try {
      const { error } = await supabase.from('socials').insert([
        {
          profile_id: profile.id,
          platform: platform,
          url: socialUrl.trim(),
          order_index: socials.length + 1,
        },
      ])
      if (error) throw error
      alert('Social profile added.')
      setSocialUrl('')
      refreshAdminData()
    } catch (err) {
      console.error(err)
      alert('Could not add the social profile.')
    }
  }

  async function handleDeleteSocial(id: string) {
    if (!confirm('Delete this social profile?')) return

    const { error } = await supabase
      .from('socials')
      .delete()
      .eq('id', id)

    if (error) {
      console.error(error)
      alert('Could not delete the social profile.')
    } else {
      setSocials(socials.filter((s) => s.id !== id))
    }
  }

  if (loggingOut) {
    return (
      <div className="min-h-screen bg-[#121316] text-[#e9e5df] flex items-center justify-center font-mono text-sm">
        Signing out...
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#121316] text-[#e9e5df] flex items-center justify-center font-mono text-sm">
        Loading admin dashboard...
      </div>
    )
  }

  if (!profile) {
    return (
      <main className="min-h-screen bg-[#121316] text-[#e9e5df] flex flex-col items-center justify-center gap-4 p-4 font-mono text-sm">
        <p>Profile not found. Please try again or sign out.</p>
        <button
          type="button"
          onClick={handleLogout}
          className="text-xs text-red-400 hover:text-red-300 border border-red-900/40 px-3 py-1.5 rounded bg-red-950/20 transition cursor-pointer"
        >
          Sign out
        </button>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#121316] text-[#e9e5df] p-6 max-w-2xl mx-auto font-sans">
      <header className="flex items-center justify-between border-b border-[#2a2d34] pb-4 mb-8">
        <div>
          <h1 className="text-xl font-bold font-mono">ADMIN PANEL</h1>
          <p className="text-xs text-[#a0a0a0] font-mono">Managing content for @{profile.slug}</p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/${profile.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-mono text-[#a0a0a0] hover:text-white border border-[#2a2d34] px-3 py-1.5 rounded transition"
          >
            ← View bio
          </a>
          <button
            type="button"
            onClick={handleCopyLink}
            className="text-xs font-mono text-[#a0a0a0] hover:text-white border border-[#2a2d34] px-3 py-1.5 rounded transition cursor-pointer"
          >
            {linkCopied ? 'Copied' : 'Copy link'}
          </button>
          <button
            onClick={handleLogout}
            className="text-xs font-mono text-red-400 hover:text-red-300 border border-red-900/40 px-3 py-1.5 rounded bg-red-950/20 transition cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 font-mono text-xs border-b border-[#2a2d34] pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('profile')}
          className={`px-3 py-1.5 rounded cursor-pointer ${activeTab === 'profile' ? 'bg-white text-black font-bold' : 'text-[#a0a0a0] hover:text-white'}`}
        >
          [ Profile ]
        </button>
        <button
          onClick={() => setActiveTab('releases')}
          className={`px-3 py-1.5 rounded cursor-pointer ${activeTab === 'releases' ? 'bg-white text-black font-bold' : 'text-[#a0a0a0] hover:text-white'}`}
        >
          [ Releases ({releases.length}) ]
        </button>
        <button
          onClick={() => setActiveTab('socials')}
          className={`px-3 py-1.5 rounded cursor-pointer ${activeTab === 'socials' ? 'bg-white text-black font-bold' : 'text-[#a0a0a0] hover:text-white'}`}
        >
          [ Socials ({socials.length}) ]
        </button>
        <button
          onClick={() => setActiveTab('links')}
          className={`px-3 py-1.5 rounded cursor-pointer ${activeTab === 'links' ? 'bg-white text-black font-bold' : 'text-[#a0a0a0] hover:text-white'}`}
        >
          [ Links ({customLinks.length}) ]
        </button>
      </div>

      {activeTab === 'profile' && (
        <ProfileForm
          key={profile.id}
          profile={profile}
          onSave={async (updatedFields) => {
            if (!profile) return

            const { data, error } = await supabase
              .from('profiles')
              .update(updatedFields)
              .eq('id', profile.id)
              .select('*')
              .single()
            if (error) throw error
            setProfile(data)
            alert('Profile updated.')
          }}
        />
      )}

      {activeTab === 'releases' && (
        <ReleasesManager
          releaseTitle={releaseTitle}
          setReleaseTitle={setReleaseTitle}
          releaseType={releaseType}
          setReleaseType={setReleaseType}
          // releaseYear={releaseYear}
          // setReleaseYear={setReleaseYear}
          releaseDate={releaseDate}
          setReleaseDate={setReleaseDate}
          releaseUrls={releaseUrls}
          setReleaseUrls={setReleaseUrls}
          setReleaseUrl={(field: ReleasePlatformField, value) =>
            setReleaseUrls((currentUrls) => ({ ...currentUrls, [field]: value }))
          }
          isUpcoming={isUpcoming}
          setIsUpcoming={setIsUpcoming}
          coverUrl={coverUrl}
          setCoverUrl={setCoverUrl}
          releases={releases}
          editingId={editingId}
          onSubmit={handleSaveRelease}
          onEdit={handleEditRelease}
          onCancelEdit={resetReleaseForm}
          onToggleActive={handleToggleReleaseActive}
          onToggleFeatured={handleToggleFeaturedRelease}
          onDelete={handleDeleteRelease}
        />
      )}

      {activeTab === 'links' && (
        <LinksManager
          linkTitle={linkTitle}
          setLinkTitle={setLinkTitle}
          linkUrl={linkUrl}
          setLinkUrl={setLinkUrl}
          customLinks={customLinks}
          releases={releases}
          onSubmit={handleAddLink}
          onDelete={handleDeleteLink}
        />
      )}

      {activeTab === 'socials' && (
        <SocialsManager
          platform={platform}
          setPlatform={setPlatform}
          socialUrl={socialUrl}
          setSocialUrl={setSocialUrl}
          socials={socials}
          onSubmit={handleAddSocial}
          onDelete={handleDeleteSocial}
        />
      )}
    </main>
  )
}
