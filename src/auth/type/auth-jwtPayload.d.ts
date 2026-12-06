export type AuthJwtPayload = {
  sub: string;
};

export type RefreshJwtPayload = {
  sub: string;
  fid: string;
  jti: string;
};