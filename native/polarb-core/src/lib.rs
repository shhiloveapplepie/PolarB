use std::collections::HashMap;

const OUTPUT_LEN: usize = 9;

static mut OUTPUT: [u8; OUTPUT_LEN] = [0; OUTPUT_LEN];

#[no_mangle]
pub extern "C" fn polarb_output_ptr() -> u32 {
    core::ptr::addr_of_mut!(OUTPUT) as *mut u8 as u32
}

#[derive(Clone, Copy)]
struct Bucket {
    r: u32,
    g: u32,
    b: u32,
    n: u32,
    score: f64,
}

fn rgb_byte(value: f64) -> u8 {
    let rounded = value.round();
    if rounded < 0.0 {
        0
    } else if rounded > 255.0 {
        255
    } else {
        rounded as u8
    }
}

#[no_mangle]
pub extern "C" fn polarb_palette(input_ptr: u32, pixel_count: u32, stride_pixels: u32) -> u32 {
    unsafe {
        let pixel_count = pixel_count as usize;
        let stride = stride_pixels as usize;
        let input = core::slice::from_raw_parts(input_ptr as *const u8, pixel_count * 4);

        let mut buckets: HashMap<[u8; 3], Bucket> = HashMap::new();
        let mut total_r: u64 = 0;
        let mut total_g: u64 = 0;
        let mut total_b: u64 = 0;
        let mut count: usize = 0;
        let mut index: usize = 0;

        while index < pixel_count {
            let base = index * 4;
            let alpha = input[base + 3] as f64 / 255.0;
            if alpha >= 0.65 {
                let r = input[base] as u32;
                let g = input[base + 1] as u32;
                let b = input[base + 2] as u32;
                let max = r.max(g).max(b);
                let min = r.min(g).min(b);
                if max >= 24 && max <= 246 && max - min >= 12 {
                    let key = [(r >> 5) as u8, (g >> 5) as u8, (b >> 5) as u8];
                    let bucket = buckets.entry(key).or_insert(Bucket {
                        r: 0,
                        g: 0,
                        b: 0,
                        n: 0,
                        score: 0.0,
                    });
                    bucket.r += r;
                    bucket.g += g;
                    bucket.b += b;
                    bucket.n += 1;
                    bucket.score += (max - min) as f64 * 0.55 + max as f64 * 0.18;
                    total_r += r as u64;
                    total_g += g as u64;
                    total_b += b as u64;
                    count += 1;
                }
            }
            index += stride;
        }

        if count == 0 {
            return 0;
        }

        let mut ranked: Vec<&Bucket> = buckets.values().collect();
        ranked.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap());

        let first = ranked[0];
        let second = if ranked.len() > 1 {
            let mut found = None;
            for item in &ranked[1..] {
                let a = item.r as f64 / item.n as f64;
                let b = item.g as f64 / item.n as f64;
                let c = item.b as f64 / item.n as f64;
                let d = first.r as f64 / first.n as f64;
                let e = first.g as f64 / first.n as f64;
                let f = first.b as f64 / first.n as f64;
                let distance = (a - d).abs() + (b - e).abs() + (c - f).abs();
                if distance > 72.0 {
                    found = Some(*item);
                    break;
                }
            }
            found.unwrap_or(&ranked[1])
        } else {
            first
        };

        let first_avg = (
            first.r as f64 / first.n as f64,
            first.g as f64 / first.n as f64,
            first.b as f64 / first.n as f64,
        );
        let second_avg = (
            second.r as f64 / second.n as f64,
            second.g as f64 / second.n as f64,
            second.b as f64 / second.n as f64,
        );
        let average = (
            total_r as f64 / count as f64,
            total_g as f64 / count as f64,
            total_b as f64 / count as f64,
        );

        let out = &mut *core::ptr::addr_of_mut!(OUTPUT);
        out[0] = rgb_byte(first_avg.0);
        out[1] = rgb_byte(first_avg.1);
        out[2] = rgb_byte(first_avg.2);
        out[3] = rgb_byte(second_avg.0);
        out[4] = rgb_byte(second_avg.1);
        out[5] = rgb_byte(second_avg.2);
        out[6] = rgb_byte(average.0);
        out[7] = rgb_byte(average.1);
        out[8] = rgb_byte(average.2);
        OUTPUT_LEN as u32
    }
}
