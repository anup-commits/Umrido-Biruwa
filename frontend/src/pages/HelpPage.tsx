import { useState } from 'react'
import { Building2, ExternalLink, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react'
import contactsData from '../data/agricultural_contacts.json'
import { useLanguage } from '../i18n/LanguageContext'
import type { Language } from '../types/api'

interface Contact {
  id:string; department:Record<Language,string>; district:string; officer:string;
  designation:Record<Language,string>; officePhone:string; mobile:string; email:string;
  website:string; source:string; verified:string; priority:number
}
const CONTACTS = contactsData as Contact[]
const DISTRICTS = ['Achham','Kanchanpur','Kailali','Dadeldhura','Doti','Darchula','Bajhang','Baitadi','Bajura']
const DISTRICT_LABELS: Record<string,Record<Language,string>> = {
  Achham:{en:'Achham',ne:'अछाम'}, Kanchanpur:{en:'Kanchanpur',ne:'कञ्चनपुर'},
  Kailali:{en:'Kailali',ne:'कैलाली'}, Dadeldhura:{en:'Dadeldhura',ne:'डडेल्धुरा'},
  Doti:{en:'Doti',ne:'डोटी'}, Darchula:{en:'Darchula',ne:'दार्चुला'},
  Bajhang:{en:'Bajhang',ne:'बझाङ्ग'}, Baitadi:{en:'Baitadi',ne:'बैतडी'},
  Bajura:{en:'Bajura',ne:'बाजुरा'},
}

export function HelpPage({ onStartScan }: { onStartScan: () => void }) {
  const { language, t } = useLanguage()
  const [district,setDistrict] = useState('All')
  const filtered = CONTACTS.filter(c => district==='All' || c.district==='All' || c.district===district)
    .sort((a,b)=>a.priority-b.priority || a.department.en.localeCompare(b.department.en))
  return (
    <div className="animate-fade-in space-y-6">
      <div><p className="text-xs font-bold tracking-[.18em] text-primary">{t('helpProvince')}</p><h1 className="mt-2 text-3xl font-extrabold text-forest">{t('expertDirectoryTitle')}</h1><p className="mt-2 text-sm text-ink-muted">{t('expertDirectorySubtitle')}</p></div>
      <section className="rounded-3xl border border-border bg-white p-5">
        <label htmlFor="district" className="text-sm font-bold text-forest">{t('districtFilter')}</label>
        <select id="district" value={district} onChange={e=>setDistrict(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-border bg-cream px-3 text-sm text-forest">
          <option value="All">{t('allDistricts')}</option>{DISTRICTS.map(d=><option key={d} value={d}>{DISTRICT_LABELS[d][language]}</option>)}
        </select>
      </section>
      <div className="rounded-2xl border border-earth/60 bg-earth-soft/70 p-4 text-sm leading-relaxed text-forest"><ShieldCheck className="mb-2 h-5 w-5 text-[#7a4b1e]"/>{t('publicContactsDisclaimer')}</div>
      <div className="space-y-4">
        {filtered.map(c=>{
          const phone=c.officePhone||c.mobile
          return <article key={c.id} className="rounded-3xl border border-border bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-forest"><Building2 className="h-5 w-5"/></span><div><h2 className="font-bold text-forest">{c.department[language]}</h2><p className="mt-1 flex items-center gap-1 text-xs text-ink-muted"><MapPin className="h-3.5 w-3.5"/>{c.district==='All'?t('allDistricts'):DISTRICT_LABELS[c.district]?.[language] ?? c.district}</p></div></div>
            {c.officer && <div className="mt-4 text-sm"><p className="font-semibold text-forest">{c.officer}</p><p className="text-ink-muted">{c.designation[language]}</p></div>}
            <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              {c.officePhone && <p><span className="text-ink-muted">{t('officePhone')}:</span> <a href={`tel:${c.officePhone.replace(/[^0-9+]/g,'')}`} className="font-semibold text-primary">{c.officePhone}</a></p>}
              {c.mobile && <p><span className="text-ink-muted">{t('mobilePhone')}:</span> <a href={`tel:${c.mobile}`} className="font-semibold text-primary">{c.mobile}</a></p>}
              {c.email && <p><span className="text-ink-muted">{t('emailLabel')}:</span> <a href={`mailto:${c.email}`} className="font-semibold text-primary">{c.email}</a></p>}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {phone && <a href={`tel:${phone.replace(/[^0-9+]/g,'')}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-primary px-5 text-sm font-bold text-white"><Phone className="h-4 w-4"/>{t('callNow')}</a>}
              {c.email && <a href={`mailto:${c.email}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-border px-4 text-sm font-bold text-forest"><Mail className="h-4 w-4"/>{t('emailLabel')}</a>}
              <a href={c.website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-border px-4 text-sm font-bold text-forest">{t('officialWebsite')}<ExternalLink className="h-4 w-4"/></a>
              <a href={c.source} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-border px-4 text-sm font-bold text-forest">{t('sourceLink')}<ExternalLink className="h-4 w-4"/></a>
            </div>
            <p className="mt-4 text-xs text-ink-muted">{t('verifiedDate')}: {c.verified}</p>
          </article>
        })}
      </div>
      <button onClick={onStartScan} className="inline-flex min-h-13 w-full items-center justify-center rounded-2xl bg-primary px-6 text-sm font-bold text-white sm:w-auto">{t('helpBackToScan')}</button>
    </div>
  )
}
