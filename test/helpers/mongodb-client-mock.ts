// Mock untuk src/lib/mongodb. Jangan taruh di folder __mocks__: Jest akan
// memakainya juga sebagai pengganti paket npm `mongodb` (ObjectId jadi undefined).
// Export a thenable (Promise-like) default that tests can set via setClient
// (or mockResolvedValue, for tests written in jest.Mock style).
const clientPromiseMock: any = {
  _value: undefined,
  setClient(v: any) {
    this._value = v
  },
  mockResolvedValue(v: any) {
    this._value = v
    return this
  },
  then(onFulfilled: any, onRejected?: any) {
    return Promise.resolve(this._value).then(onFulfilled, onRejected)
  },
}

export function getDbName(): string {
  return 'test'
}

export default clientPromiseMock
