import { useContext } from 'react'
import { ProfileContext } from '../contexts/profileContext.js'

export function useProfile() {
    return useContext(ProfileContext)?.profile ?? null
}

export function useSetProfile() {
    return useContext(ProfileContext)?.setProfile
}

export function useRefreshProfile() {
    return useContext(ProfileContext)?.refreshProfile
}

export function useBilling() {
    return useContext(ProfileContext)?.billing ?? null
}

export function useSetBilling() {
    return useContext(ProfileContext)?.setBilling
}
