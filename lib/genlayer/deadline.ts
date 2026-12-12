export async function readWithDeadline<T>(
  read: () => Promise<T>,
  milliseconds = 15_000
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error('The RPC read timed out. Its outcome is unknown; retry the read later.')
            ),
          milliseconds
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
