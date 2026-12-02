import { useEffect,useState,type FormEvent } from 'react'
import type { Membership } from '../../../models/auth'
import { apiRequest } from '../../../services/api'

const labels={name:'Shop name',description:'Description',contact_email:'Contact email',phone:'Phone',address:'Address',timezone:'Time zone',currency:'Currency',expiry_warning_days:'Expiry warning (0–365 days)',order_delay_minutes:'Order delay (1–1440 minutes)'}
type Settings = Record<Exclude<keyof typeof labels, 'name'>, string | null> & { name: string }
type Props = { membership?: Membership; onShopNameSaved?: (shopId: string, shopName: string) => void }

export default function ShopSettingsPage({ membership, onShopNameSaved }: Props) {
  const [settings,setSettings]=useState<Settings|null>(null)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const path=membership && '/shops/'+encodeURIComponent(membership.shopId)+'/settings'
  useEffect(()=>{
    if(!path)return
    const controller=new AbortController()
    apiRequest<Settings>(path,{signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setSettings(value)}).catch((e:Error)=>{if(!controller.signal.aborted)setError(e.message)})
    return ()=>controller.abort()
  },[path])
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!path || !membership || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const updated = await apiRequest<Settings>(path, {
        method: 'PUT',
        body: Object.fromEntries(new FormData(event.currentTarget)),
      })
      setSettings(updated)
      onShopNameSaved?.(membership.shopId, updated.name)
      setMessage('Shop settings saved.')
    } catch(e){setError(e instanceof Error ? e.message : 'Could not save shop settings. Try again.')} finally{setBusy(false)}
  }
  return <section><h1>Shop Settings</h1>{membership?.permissions.includes("ownership.transfer") && <p><a className="button button-secondary" href="#/app/transfer-ownership">Transfer ownership</a></p>}<p role="status">{message}</p>{error && <p className="form-message" role="alert">{error}</p>}{!settings && !error && <p role="status">Loading shop settings…</p>}{settings && <form className="workspace-edit settings-form" onSubmit={save}>
    {(Object.keys(labels) as (keyof Settings)[]).map(key=><label className="field" key={key}>{labels[key]}<input name={key} type={key==='contact_email'?'email':'text'}
      required={['name','timezone','currency'].includes(key)} defaultValue={settings[key]??''}/></label>)}
    <button className="button" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></form>}</section>
}
