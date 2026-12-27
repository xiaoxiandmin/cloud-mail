import http from '@/axios/index.js';

export function getWallpaper() {
    return http.get('/my/wallpaper')
}

export function setWallpaper(data) {
    return http.put('/my/wallpaper', data)
}
