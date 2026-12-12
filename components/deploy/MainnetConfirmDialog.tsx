'use client'
import { Button,Dialog } from '@/components/ui/Foundation'
export default function MainnetConfirmDialog({open,networkName,onConfirm,onCancel}:{open:boolean;networkName:string;onConfirm:()=>void;onCancel:()=>void}){
  return <Dialog open={open} onClose={onCancel} title="Review a real-funds environment"><p>You are preparing a deployment on {networkName}. Confirm the environment and the possibility of irreversible costs before opening the separate fee review.</p><Button onClick={onConfirm}>Continue to fee review</Button></Dialog>
}
